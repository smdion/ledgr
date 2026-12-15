/**
 * A profile's glide path reaches every reader of its mix: VPW and Projection Health read the
 * profile's own, and no reader keeps a hidden Moderate mix.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createTestCallerFor, seedStandardDataset } from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { retirementRouter } from "@/server/routers/retirement";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";

const createTestCaller = createTestCallerFor({ retirement: retirementRouter });

describe("a profile's glide path reaches the readers of its mix", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let rawDb: Awaited<ReturnType<typeof createTestCaller>>["rawDb"];
  let cleanup: () => void;
  let moderateProfile: number;
  let customProfile: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    ({ caller, db, rawDb, cleanup } = ctx);
    const { personId } = seedStandardDataset(db);
    db.insert(schema.retirementSettings)
      .values({
        personId,
        retirementAge: 65,
        endAge: 90,
        returnAfterRetirement: "0.05",
        annualInflation: "0.03",
        postRetirementInflation: "0.025",
        withdrawalRate: "0.04",
        taxMultiplier: "1.0",
        grossUpForTaxes: true,
        withdrawalStrategy: "fixed",
        gkSkipInflationAfterLoss: true,
        socialSecurityMonthly: "2500",
        ssStartAge: 67,
        enableRothConversions: false,
        enableIrmaaAwareness: false,
        enableAcaAwareness: false,
        householdSize: 2,
        filingStatus: "MFJ",
      })
      .run();
    db.insert(schema.returnRateTable)
      .values({ age: 35, rateOfReturn: "0.07" })
      .run();
    moderateProfile = db
      .insert(schema.retirementProfiles)
      .values({ name: "Readers Moderate" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    db.update(schema.retirementSettings)
      .set({ profileId: moderateProfile })
      .run();
    db.insert(schema.retirementProfilePeople)
      .values({
        profileId: moderateProfile,
        personId,
        retirementAge: 65,
        endAge: 90,
      })
      .run();
    const copy = await caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: moderateProfile,
      name: "Readers Custom",
    });
    customProfile = copy!.id;
    const classIds = db
      .select({ id: schema.assetClassParams.id })
      .from(schema.assetClassParams)
      .where(eq(schema.assetClassParams.isActive, true))
      .all()
      .map((c) => c.id);
    // A mix no system glide path holds: all in the first class.
    db.insert(schema.retirementProfileGlidePaths)
      .values(
        classIds.map((assetClassId, i) => ({
          profileId: customProfile,
          age: 40,
          assetClassId,
          allocation: i === 0 ? "1" : "0",
        })),
      )
      .run();
    db.update(schema.retirementProfiles)
      .set({ glidePath: "custom" })
      .where(eq(schema.retirementProfiles.id, customProfile))
      .run();
  });
  afterAll(() => cleanup());

  const payloadOf = async (retirementProfileId: number) =>
    (await buildEnginePayload(rawDb, await fetchRetirementData(rawDb, {}), {
      asOf: new Date(),
      retirementProfileId,
    }))!;

  it("VPW's stock share and Projection Health read the profile's mix, not Moderate's", async () => {
    const custom = (await payloadOf(customProfile)).baseEngineInput
      .stockShareByAge;
    const moderate = (await payloadOf(moderateProfile)).baseEngineInput
      .stockShareByAge;
    // The Custom mix holds one class at every age, so the share is the same at every age.
    expect(new Set(Object.values(custom!)).size).toBe(1);
    expect(new Set(Object.values(moderate!)).size).toBeGreaterThan(1);
    const { classBucketRows } = await fetchRetirementData(rawDb, {});
    const health = async (profileId: number) => {
      const payload = await payloadOf(profileId);
      return computeCurrentStockAllocationPercent(
        { mix: payload.growthModel.mix, classBucketRows },
        payload.age,
      );
    };
    expect(await health(customProfile)).not.toBe(await health(moderateProfile));
  });

  it("a profile on the mix's growth with no usable mix can't run, and says so", async () => {
    const copy = await caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: moderateProfile,
      name: "Readers Empty",
    });
    db.update(schema.retirementProfiles)
      .set({ glidePath: "custom", growth: "mix" })
      .where(eq(schema.retirementProfiles.id, copy!.id))
      .run();
    const payload = await payloadOf(copy!.id);
    expect(payload.growthModel.mixIssue).toBe("no_rows");
    expect(payload.notConfigured).toBe("no_return_rate");
    expect(payload.relevantReturnRates).toEqual([]);
  });

  it("the fixed-return plan runs at the return table, or at the mix's median rate when the profile chooses it", async () => {
    const table = [{ label: "Age 35", rate: 0.07 }];
    const onTable = await payloadOf(customProfile);
    expect(onTable.baseEngineInput.returnRates).toEqual(table);
    db.update(schema.retirementProfiles)
      .set({ growth: "mix" })
      .where(eq(schema.retirementProfiles.id, customProfile))
      .run();
    const onMix = await payloadOf(customProfile);
    const rates = onMix.baseEngineInput.returnRates;
    expect(rates[0]!.label).toBe(`Age ${onMix.age}`);
    expect(rates.length).toBeGreaterThan(20);
    expect(rates[0]!.rate).not.toBe(0.07);
    // The other profile is still on the table.
    expect(
      (await payloadOf(moderateProfile)).baseEngineInput.returnRates,
    ).toEqual(table);
  });

  it("a stored pick this version doesn't know reads as Moderate, with a note naming it", async () => {
    db.update(schema.retirementProfiles)
      .set({ glidePath: "balanced" as never })
      .where(eq(schema.retirementProfiles.id, moderateProfile))
      .run();
    const payload = await payloadOf(moderateProfile);
    expect(payload.growthModel.glidePath).toBe("default");
    expect(
      payload.baseEngineInput.inputWarnings?.some((w) =>
        w.includes("balanced"),
      ),
    ).toBe(true);
  });
});
