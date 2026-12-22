/**
 * A profile's glide path reaches every reader of its mix: VPW and Projection Health read the
 * profile's own, and no reader keeps a hidden Moderate mix.
 */
import "./setup-mocks";
import { vi, describe, it, expect, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestCallerFor, seedStandardDataset } from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { growthModelRouter } from "@/server/routers/growth-model";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { loadGrowthModel } from "@/server/services/simulation/growth-model";
import {
  centreRatesFor,
  pastYearRates,
} from "@/server/services/simulation/simulation-centre";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";

const createTestCaller = createTestCallerFor({
  growthModel: growthModelRouter,
  projection: projectionRouter,
  retirement: retirementRouter,
});
vi.mock("@/server/services/simulation/monte-carlo-worker-client", async () => {
  const { calculateMonteCarlo } =
    await import("@/lib/pure/simulation/monte-carlo");
  return {
    runMonteCarloOffThread: async (
      input: Parameters<typeof calculateMonteCarlo>[0],
    ) =>
      calculateMonteCarlo({
        ...input,
        numTrials: Math.min(input.numTrials, 5),
      }),
    getMonteCarloProgress: () => null,
  };
});

describe("a profile's glide path reaches the readers of its mix", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let rawDb: Awaited<ReturnType<typeof createTestCaller>>["rawDb"];
  let cleanup: () => void;
  let moderateProfile: number;
  let customProfile: number;
  let classIds: number[];

  beforeAll(async () => {
    const ctx = await createTestCaller();
    ({ caller, db, rawDb, cleanup } = ctx);
    const { personId } = seedStandardDataset(db);
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.05",
        annualInflation: "0.03",
        spendingRaise: "0.025",
        taxMultiplier: "1.0",
        grossUpForTaxes: true,
        withdrawalStrategy: "fixed",
        gkSkipInflationAfterLoss: true,
        enableRothConversions: false,
        enableIrmaaAwareness: false,
        enableAcaAwareness: false,
        householdSize: 2,
        filingStatus: "MFJ",
      })
      .run();
    // The one table row these cases read: PostgreSQL's test database holds the shipped rows.
    db.delete(schema.returnRateTable).run();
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
        socialSecurityMonthly: "2500",
        ssStartAge: 67,
      })
      .run();
    const copy = await caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: moderateProfile,
      name: "Readers Custom",
    });
    customProfile = copy!.id;
    classIds = db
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

  const simulate = (retirement: number) =>
    caller.projection.computeSimulation({
      selection: { retirement },
      numTrials: 100,
      accumulationOverrides: [],
      decumulationOverrides: [],
    });

  it("the Simulation runs on the profile's own Custom mix (the vanishing edit)", async () => {
    const run = await simulate(customProfile);
    const mix = run.simulationInputs!.glidePath;
    expect(mix).toHaveLength(1);
    expect(mix[0]!.allocations[classIds[0]!]).toBe(1);
    expect(run.simulationInputs!.preset).toBe("custom");
  });

  it("an edit to the Custom mix reaches the next run", async () => {
    const [first, second] = classIds as [number, number];
    const c = schema.retirementProfileGlidePaths;
    const setShare = (assetClassId: number, allocation: string) =>
      db
        .update(c)
        .set({ allocation })
        .where(
          and(eq(c.profileId, customProfile), eq(c.assetClassId, assetClassId)),
        )
        .run();
    setShare(first, "0.5");
    setShare(second, "0.5");
    const run = await simulate(customProfile);
    expect(run.simulationInputs!.glidePath[0]!.allocations[first]).toBe(0.5);
    setShare(first, "1");
    setShare(second, "0");
  });

  it("another profile keeps its own pick", async () => {
    const run = await simulate(moderateProfile);
    expect(run.simulationInputs!.preset).toBe("default");
    expect(run.simulationInputs!.glidePath.length).toBeGreaterThan(1);
  });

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

  it("a profile with no usable mix still has its Fixed-return plan; only the Simulation can't run", async () => {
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
    expect(payload.notConfigured).toBeNull();
    expect(payload.baseEngineInput.returnRates).toEqual([
      { label: "Age 35", rate: 0.07 },
    ]);
    const run = await simulate(copy!.id);
    expect(run.result).toBeNull();
    expect(run.notConfigured).toBeTruthy();
  });

  it("the Fixed-return plan always runs at the return table, whatever the mix or the stored growth column", async () => {
    const table = [{ label: "Age 35", rate: 0.07 }];
    db.update(schema.retirementProfiles)
      .set({ growth: "mix" })
      .where(eq(schema.retirementProfiles.id, customProfile))
      .run();
    for (const id of [customProfile, moderateProfile])
      expect((await payloadOf(id)).baseEngineInput.returnRates).toEqual(table);
  });

  it("the Simulation draws from the mix uncentred by default; Settings' switch centres it on the table", async () => {
    const key = "simulation_centre_on_rate_table";
    const median = (run: Awaited<ReturnType<typeof simulate>>) =>
      run.simulationInputs!.blendedMedianRate;
    // All in the first class: its own median is not the table's 7%.
    const own = await simulate(customProfile);
    expect(own.simulationInputs!.centred).toBe(false);
    expect(Math.abs(median(own) - 0.07)).toBeGreaterThan(0.005);
    // The page says why the two results differ, at the rate its growth tile shows.
    expect(own.simulationInputs!.whyResultsDiffer).toBe(
      `The Fixed-return plan grows at your growth rates, about 7.0% a year. A typical Simulation run grows at about ${(median(own) * 100).toFixed(1)}%, from market history.`,
    );
    db.insert(schema.appSettings).values({ key, value: true }).run();
    const centred = await simulate(customProfile);
    expect(centred.simulationInputs!.centred).toBe(true);
    expect(median(centred)).toBeCloseTo(0.07, 2);
    expect(centred.simulationInputs!.whyResultsDiffer).toBeNull();
    expect(centred.result!.percentileBands).not.toEqual(
      own.result!.percentileBands,
    );
    // The run's fixed-return line stays on the table either way, so it doesn't move.
    expect(centred.result!.deterministicProjection.projectionByYear).toEqual(
      own.result!.deterministicProjection.projectionByYear,
    );
    db.delete(schema.appSettings).where(eq(schema.appSettings.key, key)).run();
  });

  it("with the switch on, a run centres on its own plan's rates, a later retirement's included", async () => {
    const key = "simulation_centre_on_rate_table";
    const typed = db.select().from(schema.returnRateTable).all();
    const payloadFor = async (retirementAgeDelta: number) =>
      (await buildEnginePayload(rawDb, await fetchRetirementData(rawDb, {}), {
        asOf: new Date(),
        retirementProfileId: moderateProfile,
        retirementAgeDelta,
      }))!;
    const firstRate = async (delta: number) => {
      const { growthModel, baseEngineInput } = await payloadFor(delta);
      const rates = centreRatesFor(growthModel)(baseEngineInput);
      expect(rates).toEqual(baseEngineInput.returnRates);
      return rates![0]!.rate;
    };
    db.insert(schema.appSettings).values({ key, value: true }).run();
    try {
      // The typed table doesn't follow the retirement age; the rule's line does.
      expect(await firstRate(2)).toBe(await firstRate(0));
      db.delete(schema.returnRateTable).run();
      expect(await firstRate(2)).toBeGreaterThan(await firstRate(0));
    } finally {
      db.delete(schema.returnRateTable).run();
      db.insert(schema.returnRateTable).values(typed).run();
      db.delete(schema.appSettings)
        .where(eq(schema.appSettings.key, key))
        .run();
    }
  });

  describe("on the Money Guy mix", () => {
    const key = "simulation_centre_on_rate_table";
    const selection = { retirement: 0 };
    const pick = (glidePath: "default" | "moneyGuy") =>
      db
        .update(schema.retirementProfiles)
        .set({ glidePath })
        .where(eq(schema.retirementProfiles.id, moderateProfile))
        .run();
    /** `run` on the typed table, then on an empty one; the pick and the table are put back. */
    const onEachTable = async (
      run: (table: "typed" | "empty") => Promise<void>,
    ) => {
      const typed = db.select().from(schema.returnRateTable).all();
      selection.retirement = moderateProfile;
      try {
        await run("typed");
        db.delete(schema.returnRateTable).run();
        await run("empty");
      } finally {
        pick("default");
        db.delete(schema.returnRateTable).run();
        db.insert(schema.returnRateTable).values(typed).run();
        db.delete(schema.appSettings)
          .where(eq(schema.appSettings.key, key))
          .run();
      }
    };

    it("the Simulation grows at Money Guy's rate on Balanced's mix; the Fixed-return line stays put", async () => {
      await onEachTable(async (table) => {
        pick("default");
        const balanced = await simulate(moderateProfile);
        pick("moneyGuy");
        const run = await simulate(moderateProfile);
        const inputs = run.simulationInputs!;
        // 10% at 20, sliding evenly to 5.5% at this profile's 65.
        const rate = 0.1 - (0.045 * (inputs.currentAge - 20)) / (65 - 20);
        expect(inputs.centred, table).toBe(true);
        expect(inputs.blendedMedianRate, table).toBeCloseTo(rate, 5);
        expect(inputs.glidePath).toEqual(balanced.simulationInputs!.glidePath);
        expect(balanced.simulationInputs!.centred).toBe(false);
        expect(run.result!.deterministicProjection.projectionByYear).toEqual(
          balanced.result!.deterministicProjection.projectionByYear,
        );
      });
    });

    it("says the Simulation shares the Fixed-return plan's rates only while no table is typed", async () => {
      await onEachTable(async (table) => {
        pick("moneyGuy");
        const response = await caller.projection.computeProjection({
          selection,
          accumulationOverrides: [],
          decumulationOverrides: [],
        });
        if (!("simulationCentred" in response)) throw new Error("no metadata");
        expect(response.simulationCentred, table).toBe(table === "empty");
      });
    });

    it("the strategy comparison names the pick, even where Balanced shares its cached runs", async () => {
      await onEachTable(async (table) => {
        if (table === "typed") return;
        db.insert(schema.appSettings).values({ key, value: true }).run();
        const named = async (glidePath: "default" | "moneyGuy") => {
          pick(glidePath);
          const compared = await caller.projection.computeStrategyComparison({
            selection,
          });
          if (!("presetLabel" in compared)) throw new Error("not compared");
          return compared;
        };
        const balanced = await named("default");
        const moneyGuy = await named("moneyGuy");
        expect(balanced.presetLabel).toBe("Balanced");
        expect(moneyGuy.presetLabel).toBe("Money Guy");
        expect(moneyGuy.strategies).toEqual(balanced.strategies);
      });
    });

    it("the profile's screen gets the rates, and what Balanced alone would grow at", async () => {
      await onEachTable(async (table) => {
        const screenOf = async (glidePath: "default" | "moneyGuy") => {
          pick(glidePath);
          return caller.growthModel.get({
            retirementProfileId: moderateProfile,
          });
        };
        pick("default");
        const balanced = await simulate(moderateProfile);
        expect((await screenOf("default")).ownRates).toBeUndefined();
        const { ownRates } = await screenOf("moneyGuy");
        const today = ownRates!.today!;
        expect(today.retirementAge, table).toBe(65);
        // 10% at 20, sliding evenly to 5.5% at 65.
        expect(today.rate).toBeCloseTo(
          0.1 - (0.045 * (today.age - 20)) / (65 - 20),
          6,
        );
        expect(today.mixRates!.now).toBeCloseTo(
          balanced.simulationInputs!.blendedMedianRate,
          9,
        );
      });
    });

    it("past years' ranges centre on Money Guy's line from age 0; Balanced's never do", async () => {
      await onEachTable(async () => {
        db.delete(schema.appSettings)
          .where(eq(schema.appSettings.key, key))
          .run();
        db.insert(schema.appSettings).values({ key, value: true }).run();
        const ratesOn = async (
          glidePath: "default" | "moneyGuy",
          retirementAge: number | null,
        ) => {
          pick(glidePath);
          return pastYearRates(
            await loadGrowthModel(rawDb, moderateProfile, retirementAge),
          );
        };
        expect(await ratesOn("default", 60)).toBeUndefined();
        const line = await ratesOn("moneyGuy", 60);
        expect(line![0]).toEqual({ label: "Age 0", rate: 0.1 });
        expect(line!.at(-1)).toEqual({ label: "Age 60", rate: 0.055 });
        // No plan: the age the published mixes assume.
        const noPlan = await ratesOn("moneyGuy", null);
        expect(noPlan!.at(-1)).toEqual({ label: "Age 65", rate: 0.055 });
      });
    });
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

  it("each profile's returns: Vanguard's forecast above inflation on its own profile only; Money Guy keeps history", async () => {
    const setProfile = (values: {
      glidePath?: "default" | "moneyGuy";
      returnSource?: string;
    }) =>
      db
        .update(schema.retirementProfiles)
        .set(values as never)
        .where(eq(schema.retirementProfiles.id, moderateProfile))
        .run();
    const usEquities = async (profileId: number) => {
      const model = await loadGrowthModel(rawDb, profileId, 65);
      const us = model.dbAssetClasses.find((c) => c.name === "US Equities");
      return { model, us };
    };
    setProfile({ glidePath: "default", returnSource: "forecast" });
    const forecast = await usEquities(moderateProfile);
    expect(forecast.model.returnSource).toBe("forecast");
    expect(forecast.model.classesFrom).toBe("forecast");
    expect(forecast.us?.storedReturn).toBeCloseTo(1.06 / 1.02 - 1, 9);
    // The other profile keeps market history, as stored.
    const other = await usEquities(customProfile);
    expect(other.model.classesFrom).toBe("history");
    expect(other.us?.storedReturn).toBeCloseTo(0.066, 9);
    // Money Guy grows at its own rates: its classes stay on market history.
    setProfile({ glidePath: "moneyGuy" });
    const moneyGuy = await usEquities(moderateProfile);
    expect(moneyGuy.model.returnSource).toBe("forecast");
    expect(moneyGuy.model.classesFrom).toBe("history");
    // A stored value this version doesn't know reads as history, with a note naming it.
    setProfile({ glidePath: "default", returnSource: "oracle" });
    const unknown = await usEquities(moderateProfile);
    expect(unknown.model.classesFrom).toBe("history");
    expect(unknown.model.unreadable.some((n) => n.includes("oracle"))).toBe(
      true,
    );
    setProfile({ returnSource: "history" });
  });
});
