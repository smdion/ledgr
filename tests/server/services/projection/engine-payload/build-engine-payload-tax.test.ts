/**
 * buildEnginePayload's tax inputs: the IRMAA brackets, the profile's pinned
 * tax year and a missing withholding table. The household wiring is in
 * build-engine-payload.test.ts.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  seedPerson,
  seedFirstProfileWithRaise,
} from "../../../../routers/setup";
import {
  createTestCaller,
  getSchema,
  markPrimary,
  PERSON_VALUES,
  seedRetirementSettings,
} from "./build-engine-payload-helpers";
import { shippedRateTable } from "../../../../helpers/tax-data";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";

// ---------------------------------------------------------------------------
// The irmaa_brackets rows reach the engine payload: the seeded rows are in
// it, and an admin edit to a row moves the resolved value.
// ---------------------------------------------------------------------------
describe("buildEnginePayload — irmaa_brackets wiring", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const personId = await seedPerson(db, "Sam", "1980-01-10");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId, { filingStatus: "Single" });
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);
  });

  afterAll(() => cleanup());

  it("surfaces the seeded irmaa_brackets rows on distributionTaxRates", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const irmaa = payload!.plan.distributionTaxRates.irmaaBrackets;
    expect(irmaa).toBeDefined();
    // Seed Single tier 1 threshold (CMS 2027, the newest stored year).
    expect(irmaa!.Single?.[0]?.magiThreshold).toBe(112000);
  });

  it("an admin edit to an irmaa_brackets row moves the resolved value", async () => {
    const schema = await getSchema();
    const { and, eq } = await import("drizzle-orm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    const rawDb = db as any;
    const years = (
      rawDb
        .select({ y: schema.irmaaBrackets.taxYear })
        .from(schema.irmaaBrackets)
        .all() as { y: number }[]
    ).map((r) => r.y);
    const latestYear = Math.max(...years);
    rawDb
      .update(schema.irmaaBrackets)
      .set({
        brackets: [
          { magiThreshold: 999000, annualSurcharge: 4321 },
          { magiThreshold: 1000000, annualSurcharge: 5432 },
        ],
      })
      .where(
        and(
          eq(schema.irmaaBrackets.taxYear, latestYear),
          eq(schema.irmaaBrackets.filingStatus, "Single"),
        ),
      )
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const irmaa = payload!.plan.distributionTaxRates.irmaaBrackets;
    expect(irmaa!.Single?.[0]?.magiThreshold).toBe(999000);
    expect(irmaa!.Single?.[0]?.annualSurcharge).toBe(4321);
  });

  it("a hand-edited withholding table leaves the Projection's rate table alone", async () => {
    const schema = await getSchema();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    (db as any)
      .update(schema.taxBrackets)
      .set({ brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.5 }] })
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    expect(payload!.plan.distributionTaxRates.taxBrackets).toEqual(
      shippedRateTable("Single", 2027),
    );
  });
});

// ---------------------------------------------------------------------------
// retirement_profiles.tax_params_year pins the resolved year.
// NULL (default) => newest enacted, byte-identical to before this field
// existed. A non-null value re-prices the projection under that year's
// reference data.
// ---------------------------------------------------------------------------
describe("buildEnginePayload — tax_params_year profile pin", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let profileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();
    const personId = await seedPerson(db, "Jo", "1975-03-03");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId, { filingStatus: "MFJ" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    profileId = (db as any)
      .insert(schema.retirementProfiles)
      .values({ name: "Current Plan", growthChoice: "default", isActive: true })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).update(schema.retirementSettings).set({ profileId }).run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.retirementProfilePeople)
      .values({ profileId, personId, ...PERSON_VALUES })
      .run();
  });

  afterAll(() => cleanup());

  it("NULL pin => resolved year is the newest seeded year (2027)", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    expect(payload!.plan.distributionTaxRates.taxDataYear).toBe(2027);
    expect(payload!.plan.distributionTaxRates.standardDeduction).toBe(33200);
  });

  it("pinning the active profile to 2025 re-prices under 2025 data", async () => {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfiles)
      .set({ taxParamsYear: 2025 })
      .where(eq(schema.retirementProfiles.id, profileId))
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    expect(payload!.plan.distributionTaxRates.taxDataYear).toBe(2025);
    // 2025 MFJ standard deduction is 31500 (OBBBA); 2027 is 33200.
    expect(payload!.plan.distributionTaxRates.standardDeduction).toBe(31500);
  });

  it("each tax table carries its own year (pinned 2025; the seed has every 2025 table)", async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    const r = payload!.plan.distributionTaxRates;
    expect(r.taxBracketsYear).toBe(2025);
    expect(r.ltcgBracketsYear).toBe(2025);
    // 2025's own IRMAA table (the fallback to the oldest complete year is
    // covered in tests/pure/tax/resolve-tax-params.test.ts).
    expect(r.irmaaBracketsYear).toBe(2025);
    expect(r.irmaaBrackets).toBeDefined();
  });

  // resolveTaxParams's candidateYears() is
  // sourced from contribution_limits ALONE (not the union of all five
  // reference tables) specifically so a year like this — tax_brackets
  // seeded, contribution_limits not — is never selectable at all, pinned
  // or not. Pinning taxParamsYear to 2030 here degrades via "nearest" to
  // the newest year that DOES have complete data (2027), never throws.
  // requireLimit() still throws for a genuinely incomplete resolved year
  // (see the contribution-limits-completeness coverage in
  // tests/pure/tax/resolve-tax-params.test.ts) — that's the case this test used to
  // exercise before the fix, but candidateYears() now makes that case
  // unreachable through normal resolution, closing the outage vector
  // where an admin seeding one table early could 500 every household's
  // projections.
  it("pinning a year with brackets but no contribution_limits row degrades to nearest, never throws", async () => {
    const schema = await getSchema();
    const { eq } = await import("drizzle-orm");
    // A year with tax_brackets seeded but deliberately NO
    // contribution_limits row — the drift-window scenario, taken to its
    // extreme (zero limits rows for the resolved year, not just a partial
    // set).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.taxBrackets)
      .values({
        taxYear: 2030,
        filingStatus: "MFJ",
        w4Checkbox: false,
        brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
      })
      .run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfiles)
      .set({ taxParamsYear: 2030 })
      .where(eq(schema.retirementProfiles.id, profileId))
      .run();

    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, { asOf: new Date() });
    expect(payload!.plan.distributionTaxRates.taxDataYear).toBe(2027);
    expect(payload!.plan.distributionTaxRates.standardDeduction).toBe(33200);

    // Clean up so later tests in this describe block aren't affected by
    // vitest's shared beforeAll DB (none currently follow, but be defensive).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementProfiles)
      .set({ taxParamsYear: null })
      .where(eq(schema.retirementProfiles.id, profileId))
      .run();
  });
});

describe("buildEnginePayload — no withholding tables at all", () => {
  it("refuses to project rather than tax every withdrawal at a flat default", async () => {
    const ctx = await createTestCaller();
    try {
      const schema = await getSchema();
      const personId = await seedPerson(ctx.db, "Jo", "1975-03-03");
      await markPrimary(ctx.db, personId);
      await seedRetirementSettings(ctx.db, personId, { filingStatus: "MFJ" });
      seedFirstProfileWithRaise(ctx.db, null, PERSON_VALUES);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (ctx.db as any).delete(schema.taxBrackets).run();
      const data = await fetchRetirementData(ctx.rawDb, {});
      await expect(
        buildEnginePayload(ctx.rawDb, data, { asOf: new Date() }),
      ).rejects.toThrow(/withholding/);
    } finally {
      ctx.cleanup();
    }
  });
});
