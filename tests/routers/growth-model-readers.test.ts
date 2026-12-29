/**
 * A profile's growth choice reaches every reader: the plan and the Simulation grow at it, and VPW
 * and Projection Health read its mix.
 */
import "./setup-mocks";
import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
} from "vitest";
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
    moderateProfile = db
      .insert(schema.retirementProfiles)
      .values({ name: "Readers Moderate", growthChoice: "default" })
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
        socialSecurityPia: "2500",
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
      .set({ growthChoice: "custom" })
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

  const project = (retirement: number) =>
    caller.projection.computeProjection({
      selection: { retirement },
      accumulationOverrides: [],
      decumulationOverrides: [],
    });

  it("a mix that can't be used, or no choice, stops the plan and the Simulation alike", async () => {
    const copy = await caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: moderateProfile,
      name: "Readers Empty",
    });
    for (const [growthChoice, reason] of [
      ["custom", "no_glide_path"],
      [null, "no_growth_choice"],
    ] as const) {
      db.update(schema.retirementProfiles)
        .set({ growthChoice })
        .where(eq(schema.retirementProfiles.id, copy!.id))
        .run();
      expect(await project(copy!.id)).toEqual({
        result: null,
        notConfigured: reason,
      });
      expect((await simulate(copy!.id)).result).toBeNull();
    }
    // The other profiles keep their plans.
    expect((await project(moderateProfile)).result).not.toBeNull();
  });

  it("on a mix, a typical Simulation run grows at the plan's own rate today", async () => {
    for (const id of [customProfile, moderateProfile]) {
      const { returnRates } = (await payloadOf(id)).baseEngineInput;
      const run = await simulate(id);
      expect(run.simulationInputs!.blendedMedianRate).toBeCloseTo(
        returnRates[0]!.rate,
        9,
      );
    }
    const first = async (id: number) =>
      (await payloadOf(id)).baseEngineInput.returnRates[0]!.rate;
    expect(await first(customProfile)).not.toBe(await first(moderateProfile));
  });

  it("on Money Guy, a run centres on its own plan's rates, a later retirement's included", async () => {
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
    choose("moneyGuy");
    expect(await firstRate(2)).toBeGreaterThan(await firstRate(0));
    choose("default");
  });

  const choose = (growthChoice: "default" | "moneyGuy") =>
    db
      .update(schema.retirementProfiles)
      .set({ growthChoice })
      .where(eq(schema.retirementProfiles.id, moderateProfile))
      .run();

  describe("on the Money Guy choice", () => {
    afterEach(() => choose("default"));

    it("the plan and the Simulation grow at Money Guy's rate, on Balanced's mix", async () => {
      choose("default");
      const balanced = await simulate(moderateProfile);
      choose("moneyGuy");
      const inputs = (await simulate(moderateProfile)).simulationInputs!;
      // 10% at 20, sliding evenly to 5.5% at this profile's 65.
      const rate = 0.1 - (0.045 * (inputs.currentAge - 20)) / (65 - 20);
      expect(inputs.blendedMedianRate).toBeCloseTo(rate, 5);
      const { returnRates } = (await payloadOf(moderateProfile))
        .baseEngineInput;
      expect(returnRates[0]!.rate).toBeCloseTo(rate, 5);
      expect(inputs.glidePath).toEqual(balanced.simulationInputs!.glidePath);
    });

    it("the strategy comparison names the choice", async () => {
      const named = async (growthChoice: "default" | "moneyGuy") => {
        choose(growthChoice);
        const compared = await caller.projection.computeStrategyComparison({
          selection: { retirement: moderateProfile },
        });
        if (!("presetLabel" in compared)) throw new Error("not compared");
        return { key: compared.presetKey, label: compared.presetLabel };
      };
      expect(await named("default")).toEqual({
        key: "default",
        label: "Balanced",
      });
      expect(await named("moneyGuy")).toEqual({
        key: "moneyGuy",
        label: "Money Guy",
      });
    });

    it("the profile's screen gets the rates, and what Balanced alone would grow at", async () => {
      const screenOf = async (growthChoice: "default" | "moneyGuy") => {
        choose(growthChoice);
        return caller.growthModel.get({ retirementProfileId: moderateProfile });
      };
      const onBalanced = await screenOf("default");
      const balanced = await simulate(moderateProfile);
      expect(onBalanced.ownRates).toBeUndefined();
      const { ownRates } = await screenOf("moneyGuy");
      const today = ownRates!.today!;
      expect(today.retirementAge).toBe(65);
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

    it("past years' ranges centre on Money Guy's line from age 0; Balanced's don't", async () => {
      const ratesOn = async (
        growthChoice: "default" | "moneyGuy",
        retirementAge: number,
      ) => {
        choose(growthChoice);
        return pastYearRates(
          await loadGrowthModel(rawDb, moderateProfile, retirementAge),
          retirementAge,
        );
      };
      expect(await ratesOn("default", 60)).toBeUndefined();
      const line = await ratesOn("moneyGuy", 60);
      expect(line![0]).toEqual({ label: "Age 0", rate: 0.1 });
      expect(line!.at(-1)).toEqual({ label: "Age 60", rate: 0.055 });
    });
  });

  it("each profile's returns: Vanguard's forecast above inflation on its own profile only; Money Guy keeps history", async () => {
    const setProfile = (values: {
      growthChoice?: "default" | "moneyGuy";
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
    setProfile({ growthChoice: "default", returnSource: "forecast" });
    const forecast = await usEquities(moderateProfile);
    expect(forecast.model.returnSource).toBe("forecast");
    expect(forecast.model.classesFrom).toBe("forecast");
    expect(forecast.us?.storedReturn).toBeCloseTo(1.06 / 1.02 - 1, 9);
    // The other profile keeps market history, as stored.
    const other = await usEquities(customProfile);
    expect(other.model.classesFrom).toBe("history");
    expect(other.us?.storedReturn).toBeCloseTo(0.066, 9);
    // Money Guy grows at its own rates: its classes stay on market history.
    setProfile({ growthChoice: "moneyGuy" });
    const moneyGuy = await usEquities(moderateProfile);
    expect(moneyGuy.model.returnSource).toBe("forecast");
    expect(moneyGuy.model.classesFrom).toBe("history");
    // A stored value this version doesn't know reads as history, with a note naming it.
    setProfile({ growthChoice: "default", returnSource: "oracle" });
    const unknown = await usEquities(moderateProfile);
    expect(unknown.model.classesFrom).toBe("history");
    expect(unknown.model.unreadable.some((n) => n.includes("oracle"))).toBe(
      true,
    );
    setProfile({ returnSource: "history" });
  });

  // "Swings at zero" is every asset class at 0% volatility and inflation at 0% spread, saved as the
  // household saves them, so the plan's rates and the draws both come from classes that don't swing.
  it("with the swings at zero, every Simulation run is the plan to the cent, on a mix and on Money Guy", async () => {
    db.update(schema.assetClassParams).set({ stdDev: "0" }).run();
    db.insert(schema.appSettings)
      .values({ key: "mc_inflation_overrides", value: { stdDev: 0 } })
      .run();
    const cents = (amount: number) => Math.round(amount * 100);
    for (const growthChoice of ["default", "moneyGuy"] as const) {
      choose(growthChoice);
      const plan = (await project(moderateProfile)).result!.projectionByYear;
      const bands = (await simulate(moderateProfile)).result!.percentileBands;
      expect(bands.length).toBeGreaterThan(50);
      // Money Guy's 5.5% puts a year's growth on an exact half cent, which the last bit of the
      // centred rate rounds either way: a cent then, grown to 3 cents by the last year.
      const apart = growthChoice === "moneyGuy" ? 3 : 0;
      for (const key of ["p5", "p50", "p95"] as const)
        bands.forEach((band, i) =>
          expect(
            Math.abs(cents(band[key]) - cents(plan[i]!.retirementBalance)),
            `${growthChoice} ${key} ${plan[i]!.year}`,
          ).toBeLessThanOrEqual(apart),
        );
      expect(bands).toHaveLength(plan.length);
    }
  });
});
