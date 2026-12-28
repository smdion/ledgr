/**
 * retirementSettings.upsert keeps "every person with a settings row in a
 * profile has a per-person row" (settings-for.ts): a save makes a missing
 * one from the sent ages and otherwise writes no age or benefit; each
 * person's own retirement age and Social Security reach the engine.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestCallerFor, seedPerson, seedStandardDataset } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { retirementRouter } from "@/server/routers/retirement";

const createTestCaller = createTestCallerFor({
  retirement: retirementRouter,
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const household = {
  endAge: 95,
  returnAfterRetirement: "0.05",
  annualInflation: "0.025",
  salaryAnnualIncrease: "0.03",
};

let ctx: Ctx;
let primary: number;
let partner: number;

beforeEach(async () => {
  ctx = await createTestCaller();
  ({ personId: primary } = seedStandardDataset(ctx.db));
  partner = await seedPerson(ctx.db, "Alex", "1978-06-20");
  ctx.db
    .insert(schema.returnRateTable)
    .values([
      { age: 0, rateOfReturn: "0.07" },
      { age: 65, rateOfReturn: "0.05" },
    ])
    .run();
});
afterEach(() => ctx.cleanup());

const saveSettings = (
  personId: number,
  fields: {
    retirementAge: number;
    endAge?: number;
    annualInflation?: string;
  },
) =>
  ctx.caller.retirement.retirementSettings.upsert({
    ...household,
    ...fields,
    personId,
  });

async function engineSettingsFor(personId: number) {
  const data = await fetchRetirementData(ctx.rawDb, {});
  const payload = await buildEnginePayload(ctx.rawDb, data, {
    asOf: new Date(),
  });
  if (!payload) throw new Error("expected a payload for the seeded household");
  return {
    own: payload.perPersonSettings.find((p) => p.personId === personId),
    socialSecurity: payload.baseEngineInput.socialSecurityEntries?.find(
      (e) => e.personId === personId,
    ),
  };
}

const ownRow = (personId: number) =>
  ctx.db
    .select()
    .from(schema.retirementProfilePeople)
    .where(eq(schema.retirementProfilePeople.personId, personId))
    .all();

const activeProfileId = () =>
  ctx.db.select().from(schema.retirementProfiles).all()[0]!.id;

const deleteOwnRow = (profileId: number, personId: number) =>
  ctx.db
    .delete(schema.retirementProfilePeople)
    .where(
      and(
        eq(schema.retirementProfilePeople.profileId, profileId),
        eq(schema.retirementProfilePeople.personId, personId),
      ),
    )
    .run();

/** The person's own values, on their per-person row in the first profile. */
const savePerson = (
  personId: number,
  fields: {
    retirementAge?: number;
    socialSecurityPia?: string;
    ssStartAge?: number;
  },
) =>
  ctx.caller.retirement.retirementProfilePeople.upsertPerson({
    profileId: activeProfileId(),
    personId,
    ...fields,
  });

describe("retirementSettings.upsert with a Retirement profile", () => {
  it("a second person's own retirement age and Social Security reach the engine", async () => {
    // The first save makes the profile, with a per-person row for each person.
    await saveSettings(primary, { retirementAge: 48 });
    await savePerson(primary, { socialSecurityPia: "2400" });
    await savePerson(partner, {
      retirementAge: 46,
      socialSecurityPia: "1900",
      ssStartAge: 65,
    });

    const { own, socialSecurity } = await engineSettingsFor(partner);
    expect(own?.retirementAge).toBe(46);
    expect(Number(own?.socialSecurityPia)).toBe(1900);
    expect(own?.ssStartAge).toBe(65);
    // 24 months before full retirement age, 5/9% each: $22,800 × 0.866667.
    expect(socialSecurity?.annualAmount).toBeCloseTo(19_760, 2);
    expect((await engineSettingsFor(primary)).own?.retirementAge).toBe(48);
  });

  it("a person with a settings row but no per-person row gets one from the sent ages, and no benefit", async () => {
    await saveSettings(primary, { retirementAge: 48 });
    await savePerson(partner, { socialSecurityPia: "1900" });
    const profileId = activeProfileId();
    deleteOwnRow(profileId, partner);

    await saveSettings(partner, { retirementAge: 46 });

    expect(
      ownRow(partner).map((r) => [
        r.profileId,
        r.retirementAge,
        r.endAge,
        r.socialSecurityPia,
      ]),
    ).toEqual([[profileId, 46, 95, null]]);
  });

  it("a save with no settings row yet leaves the person's own row as it is", async () => {
    await saveSettings(primary, { retirementAge: 48 });
    await savePerson(partner, {
      retirementAge: 46,
      socialSecurityPia: "1900",
    });
    ctx.db
      .delete(schema.retirementSettings)
      .where(eq(schema.retirementSettings.personId, partner))
      .run();

    await saveSettings(partner, { retirementAge: 47 });

    const [row] = ownRow(partner);
    expect(row?.retirementAge).toBe(46);
    expect(Number(row?.socialSecurityPia)).toBe(1900);
  });

  it("a settings save's end age changes no per-person row", async () => {
    await saveSettings(primary, { retirementAge: 48 });
    await saveSettings(partner, { retirementAge: 46, endAge: 90 });

    expect(ownRow(primary)[0]?.endAge).toBe(95);
    expect(ownRow(partner)[0]?.endAge).toBe(95);
  });

  it("a save that sends back the stored ages keeps the person's own edits", async () => {
    await saveSettings(primary, { retirementAge: 48 });
    const profileId = activeProfileId();
    await ctx.caller.retirement.retirementProfilePeople.upsertPerson({
      profileId,
      personId: primary,
      retirementAge: 52,
      socialSecurityPia: "3000",
    });

    // The Profile settings band sends the settings row's own ages with its change.
    await saveSettings(primary, {
      retirementAge: 48,
      annualInflation: "0.03",
    });

    const [row] = ownRow(primary);
    expect(row?.retirementAge).toBe(52);
    expect(Number(row?.socialSecurityPia)).toBe(3000);
  });
});
