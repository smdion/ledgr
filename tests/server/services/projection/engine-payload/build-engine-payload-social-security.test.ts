/**
 * buildEnginePayload's Social Security inputs: the PIA for one person and
 * for two, and the spousal filed gate. The household wiring is in
 * build-engine-payload.test.ts.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { seedPerson } from "../../../../routers/setup";
import {
  createTestCaller,
  getSchema,
  markPrimary,
  seedRetirementSettings,
} from "./build-engine-payload-helpers";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";

// socialSecurityPia is opt-in. A single-person household with PIA set
// routes through the SCALAR socialSecurityAnnual field, NOT
// socialSecurityEntries — populating entries for a single-person
// household would be wrong: socialSecurityEntries is also the engine's
// ONLY source for per-person RMD tracking (rmdStartAgeByPerson in
// projection-year-handlers/context.ts), so populating it for a
// single-person household silently changes RMD behavior (and net worth)
// as a side effect of an SS-only feature. See the long comment on
// socialSecurityEntries in build-engine-payload.ts.
describe("buildEnginePayload — socialSecurityPia (opt-in, step 5)", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personId: number;
  let profileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();

    // Born 1963 -> FRA 67y0m (1960+ band), matching
    // tests/pure/retirement/social-security.test.ts's own fixture so the
    // expected multiplier is the same well-known value.
    personId = await seedPerson(db, "Pat", "1963-04-10");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    profileId = (db as any)
      .insert(schema.retirementProfiles)
      .values({ name: "Current Plan" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).update(schema.retirementSettings).set({ profileId }).run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.retirementProfilePeople)
      .values({
        profileId,
        personId,
        retirementAge: 65,
        endAge: 95,
        socialSecurityMonthly: "3000",
        ssStartAge: 62, // 60 months early at FRA 67 -> 0.70 multiplier
        // No socialSecurityPia yet — set per-test below where needed.
      })
      .run();
  });

  afterAll(() => cleanup());

  // Reset the row to its known-clean baseline after every test, regardless
  // of pass/fail — a test that seeds a divergent ssStartAge (or fails
  // partway through) must never leak state into the next test in this block.
  afterEach(async () => {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfilePeople)
      .set({ ssStartAge: 62, socialSecurityPia: null })
      .where(eq(schema.retirementProfilePeople.personId, personId))
      .run();
  });

  async function setPia(value: string | null) {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfilePeople)
      .set({ socialSecurityPia: value })
      .where(eq(schema.retirementProfilePeople.personId, personId))
      .run();
  }

  it("without PIA set, a single-person household stays on the scalar path (no socialSecurityEntries)", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    expect(payload!.baseEngineInput.socialSecurityEntries).toBeUndefined();
    expect(payload!.baseEngineInput.socialSecurityAnnual).toBe(36000);
    expect(payload!.baseEngineInput.ssStartAge).toBe(62);
  });

  it("with PIA set, a single-person household stays on the scalar path with the claiming-age-adjusted amount — socialSecurityEntries is still undefined", async () => {
    await setPia("4000"); // PIA $4000/mo = $48000/yr at FRA

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    // The load-bearing regression check: entries must NOT be populated for
    // a single-person household just because PIA is set.
    expect(payload!.baseEngineInput.socialSecurityEntries).toBeUndefined();
    // FRA 67, claiming at 62 (60 months early) -> 0.70 multiplier (SSA's
    // own published table, same golden value tests/config/
    // social-security.test.ts checks against directly).
    expect(payload!.baseEngineInput.socialSecurityAnnual).toBeCloseTo(
      48000 * 0.7,
      2,
    );
    expect(payload!.baseEngineInput.ssStartAge).toBe(62);

    await setPia(null);
  });

  it("an empty-string PIA (blank form field) is treated as not-opted-in, not NaN", async () => {
    await setPia("");

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    expect(payload!.baseEngineInput.socialSecurityAnnual).toBe(36000);
    expect(Number.isNaN(payload!.baseEngineInput.socialSecurityAnnual)).toBe(
      false,
    );

    await setPia(null);
  });

  it('a "0" PIA is treated as not-opted-in, not a $0 benefit', async () => {
    await setPia("0");

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    // Falls back to the flat socialSecurityMonthly (36000), NOT 0.
    expect(payload!.baseEngineInput.socialSecurityAnnual).toBe(36000);

    await setPia(null);
  });

  // The claiming age the PIA is adjusted for is the one the projection
  // starts the benefit at: both read retirement_profile_people.ss_start_age.
  it("uses retirement_profile_people's ssStartAge for BOTH the PIA adjustment and the emitted ssStartAge", async () => {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfilePeople)
      .set({ ssStartAge: 70, socialSecurityPia: "4000" })
      .where(eq(schema.retirementProfilePeople.personId, personId))
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    // The emitted ssStartAge must be 70 (the per-person value), and the
    // amount must be adjusted for claiming at 70 (delayed credits).
    expect(payload!.baseEngineInput.ssStartAge).toBe(70);
    // FRA 67, claiming at 70 (36 months delayed) -> 1.24 multiplier (SSA's
    // own published table).
    expect(payload!.baseEngineInput.socialSecurityAnnual).toBeCloseTo(
      48000 * 1.24,
      2,
    );
    // afterEach resets the row's ssStartAge to 62 and clears PIA.
  });
});

describe("buildEnginePayload — socialSecurityPia, two-person household", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personAId: number;
  let personBId: number;
  let profileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();

    personAId = await seedPerson(db, "Alex", "1963-04-10"); // FRA 67
    personBId = await seedPerson(db, "Sam", "1965-09-20"); // FRA 67
    await markPrimary(db, personAId);
    await seedRetirementSettings(db, personAId);
    await seedRetirementSettings(db, personBId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    profileId = (db as any)
      .insert(schema.retirementProfiles)
      .values({ name: "Current Plan" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).update(schema.retirementSettings).set({ profileId }).run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.retirementProfilePeople)
      .values([
        {
          profileId,
          personId: personAId,
          retirementAge: 65,
          endAge: 95,
          socialSecurityMonthly: "3000",
          ssStartAge: 62, // 60 months early at FRA 67 -> 0.70
          socialSecurityPia: "4000", // opted in
        },
        {
          profileId,
          personId: personBId,
          retirementAge: 65,
          endAge: 95,
          socialSecurityMonthly: "1800",
          ssStartAge: 67, // exactly at FRA -> 1.0, no PIA set
        },
      ])
      .run();
  });

  afterAll(() => cleanup());

  it("multi-person households already populated entries before this feature — that's unaffected by PIA either way", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    const entries = payload!.baseEngineInput.socialSecurityEntries;
    expect(entries).toHaveLength(2);
  });

  it("the PIA person gets their own claiming-age-adjusted benefit (spousal doesn't beat it — the other has no PIA)", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    const alex = payload!.baseEngineInput.socialSecurityEntries!.find(
      (e) => e.personId === personAId,
    )!;
    // Alex: PIA $4000/mo = $48000/yr, claiming at 62 (60mo early, FRA 67) ->
    // 0.70 own benefit. Sam has NO PIA, so there's no spouse's PIA to take
    // 50% of — spousal is skipped, Alex keeps their own.
    expect(alex.annualAmount).toBeCloseTo(48000 * 0.7, 2);
  });

  it("the non-PIA spouse gets the GREATER of their flat benefit or 50% of the PIA spouse's PIA (MFJ + 2 people)", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });

    const sam = payload!.baseEngineInput.socialSecurityEntries!.find(
      (e) => e.personId === personBId,
    )!;
    // Sam's own: flat $1800/mo = $21600/yr. Spousal: Alex's PIA is
    // $48000/yr; Alex (the worker) files at 62, i.e. before Sam claims at
    // 67, so spousal is available. Sam claims at 67 = Sam's OWN FRA (born
    // 1965 -> FRA 67), so no spousal reduction -> 50% * 48000 * 1.0 =
    // $24000. max(21600, 24000) = 24000, Sam is bumped to the spousal amount.
    expect(sam.annualAmount).toBeCloseTo(24000, 2);
  });

  it("pays the spousal top-up from the worker's filing year, not before", async () => {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // Push Alex (the PIA worker) out to claim at 70, while Sam still claims
    // at 67: SSA pays no spousal benefit until the worker files (42 USC
    // 402(b)(1)), so Sam keeps their own flat $21600 until 2033 (Alex, born
    // 1963, at 70), then 50% × $48000 = $24000 (Sam is past FRA then).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfilePeople)
      .set({ ssStartAge: 70 })
      .where(eq(schema.retirementProfilePeople.personId, personAId))
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const sam = payload!.baseEngineInput.socialSecurityEntries!.find(
      (e) => e.personId === personBId,
    )!;
    expect(sam.annualAmount).toBe(21600);
    // From April 2033, Alex's birth month.
    expect(sam.fromSpouseFiling).toEqual({
      year: 2033,
      month: 4,
      annualAmount: 24000,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfilePeople)
      .set({ ssStartAge: 62 })
      .where(eq(schema.retirementProfilePeople.personId, personAId))
      .run();
  });

  it("does NOT apply spousal math when the household files Single (not married)", async () => {
    const schema = await getSchema();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementSettings)
      .set({ filingStatus: "Single" })
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const sam = payload!.baseEngineInput.socialSecurityEntries!.find(
      (e) => e.personId === personBId,
    )!;
    // Single filing -> not treated as spouses -> Sam keeps their own flat
    // $21600, no spousal bump.
    expect(sam.annualAmount).toBe(21600);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementSettings)
      .set({ filingStatus: "MFJ" })
      .run();
  });
});

describe("buildEnginePayload — spousal 'worker has filed' gate, mismatched birth years", () => {
  // Regression coverage: an earlier version of the "worker has filed"
  // gate compared claiming AGES (`other.ssStartAge <= ps.ssStartAge`), but the
  // engine pays each person at their OWN age, so two spouses who reach
  // their claiming age in different CALENDAR YEARS need the comparison
  // done in calendar years (`birthYear + startAge`), not ages. Both people
  // here share FRA 67 (1960 is the "1960+" band boundary, same as 1990) so
  // the spousal reduction SCHEDULE is identical for both — isolating the
  // filed-gate itself as the only variable.
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;

  afterAll(() => cleanup());

  it("uses calendar years, not ages: an older worker who already filed decades earlier still triggers a younger spouse's top-up", async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();

    // Older worker: born 1960, PIA $48000/yr, claims at 65 -> files in
    // calendar year 2025.
    const workerId = await seedPerson(db, "Worker", "1960-01-15");
    // Younger spouse: born 1990, no PIA (flat $1200/mo), claims at 62 ->
    // files in calendar year 2052 -- decades after the worker already
    // filed, so the top-up must apply.
    const spouseId = await seedPerson(db, "Spouse", "1990-06-20");
    await markPrimary(db, workerId);
    await seedRetirementSettings(db, workerId);
    await seedRetirementSettings(db, spouseId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profileId = (db as any)
      .insert(schema.retirementProfiles)
      .values({ name: "Current Plan" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).update(schema.retirementSettings).set({ profileId }).run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.retirementProfilePeople)
      .values([
        {
          profileId,
          personId: workerId,
          retirementAge: 65,
          endAge: 95,
          socialSecurityMonthly: "0",
          ssStartAge: 65, // ages alone: 65 <= 62 is false (old buggy gate)
          socialSecurityPia: "4000", // $48000/yr
        },
        {
          profileId,
          personId: spouseId,
          retirementAge: 62,
          endAge: 95,
          socialSecurityMonthly: "1200",
          ssStartAge: 62, // FRA 67, 60mo early -> spousal multiplier 0.65
        },
      ])
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const spouse = payload!.baseEngineInput.socialSecurityEntries!.find(
      (e) => e.personId === spouseId,
    )!;

    // Spouse's own: flat $1200/mo = $14400/yr. Spousal: 50% * $48000 *
    // 0.65 (spousal reduction at 62, FRA 67) = $15600. max(14400, 15600)
    // = 15600 -- the bump only happens if the filed gate correctly reads
    // this as "the worker filed in 2025, decades before the spouse claims
    // in 2052." The old age-only gate (65 <= 62) would wrongly withhold
    // it and leave this at 14400.
    expect(spouse.annualAmount).toBeCloseTo(15600, 2);
  });
});
