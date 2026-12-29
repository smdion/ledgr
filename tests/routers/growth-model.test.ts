/**
 * A profile's growth model, one definition: its one growth choice (a system glide path, its own
 * Custom rows or Money Guy's rates), the yearly rates the plan grows at under it, and the
 * household-wide assumptions every choice shares.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestCallerFor } from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import {
  loadGrowthModel,
  planGrowth,
} from "@/server/services/simulation/growth-model";

const createTestCaller = createTestCallerFor({});

const plan = {
  asOfDate: new Date("2026-06-01T12:00:00"),
  currentAge: 40,
  retirementYear: 2046,
  projectionEndYear: 2056,
};
const INFLATION = 0.03;

describe("growth model", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  let moderate: number;
  let aggressive: number;
  let onModerate: number;
  let onCustom: number;
  let otherCustom: number;

  /** A profile's model for a plan that retires at 60. */
  const modelOf = (profileId: number | null) =>
    loadGrowthModel(ctx.rawDb, profileId, 60);
  const profile = (name: string, growthChoice: string | null) =>
    ctx.db
      .insert(sqlite.retirementProfiles)
      .values({ name, growthChoice: growthChoice as "default" | null })
      .returning()
      .get().id;
  const shares = (age: number, stockShare: number) => [
    { age, assetClassId: stocks, allocation: String(stockShare) },
    { age, assetClassId: bonds, allocation: String(1 - stockShare) },
  ];
  const systemMix = (presetId: number, stockShare: number) =>
    ctx.db
      .insert(sqlite.simulationPresetGlidePaths)
      .values(shares(40, stockShare).map((s) => ({ ...s, presetId })))
      .run();
  const customMix = (profileId: number, stockShare: number) =>
    ctx.db
      .insert(sqlite.retirementProfileGlidePaths)
      .values(shares(40, stockShare).map((s) => ({ ...s, profileId })))
      .run();

  beforeAll(async () => {
    ctx = await createTestCaller();
    const db = ctx.db;
    clearSimulationPresets(db);
    db.delete(sqlite.retirementProfileGlidePaths).run();
    const cls = (name: string, meanReturn: string, stdDev: string) =>
      db
        .insert(sqlite.assetClassParams)
        .values({ name, meanReturn, stdDev })
        .returning()
        .get().id;
    stocks = cls("Growth Stocks", "0.09", "0.16");
    bonds = cls("Growth Bonds", "0.04", "0.05");
    const preset = (key: string) =>
      db
        .insert(sqlite.simulationPresets)
        .values({ key, label: key })
        .returning()
        .get().id;
    moderate = preset("default");
    aggressive = preset("aggressive");
    systemMix(moderate, 0.6);
    systemMix(aggressive, 0.9);
    db.insert(sqlite.glidePathAllocations)
      .values([
        { age: 40, assetClassId: stocks, allocation: "0.1" },
        { age: 40, assetClassId: bonds, allocation: "0.9" },
      ])
      .run();
    onModerate = profile("GM Moderate", "default");
    onCustom = profile("GM Custom", "custom");
    otherCustom = profile("GM Other custom", "custom");
    customMix(onCustom, 0.3);
    customMix(otherCustom, 0.2);
  });
  afterAll(() => ctx.cleanup());

  it("a system glide path: its own rows, the table's classes and the household's spread and clamp", async () => {
    const m = await modelOf(onModerate);
    expect(m.growthChoice).toBe("default");
    expect(m.found).toBe(true);
    expect(m.mix[0]!.allocations[stocks]).toBeCloseTo(0.6);
    expect(m.assetClasses.find((c) => c.id === stocks)).toMatchObject({
      meanReturn: 0.09,
      stdDev: 0.16,
    });
    expect(m.inflationRisk.stdDev).toBe(0.012);
    expect([m.returnClampMin, m.returnClampMax]).toEqual([-0.5, 1]);
    expect(m.notConfigured).toBeNull();
  });

  it("Custom reads this profile's rows, never another's or the retired household table", async () => {
    const m = await modelOf(onCustom);
    expect(m.growthChoice).toBe("custom");
    expect(m.label).toBe("Custom");
    expect(m.mix[0]!.allocations[stocks]).toBeCloseTo(0.3);
    const other = await modelOf(otherCustom);
    expect(other.mix[0]!.allocations[stocks]).toBeCloseTo(0.2);
  });

  it("an edit to a system glide path reaches every profile on it", async () => {
    const setStocks = (share: number, bondShare: number) => {
      const g = sqlite.simulationPresetGlidePaths;
      ctx.db
        .update(g)
        .set({ allocation: String(share) })
        .where(and(eq(g.presetId, moderate), eq(g.assetClassId, stocks)))
        .run();
      ctx.db
        .update(g)
        .set({ allocation: String(bondShare) })
        .where(and(eq(g.presetId, moderate), eq(g.assetClassId, bonds)))
        .run();
    };
    const before = await modelOf(onModerate);
    setStocks(0.7, 0.3);
    const after = await modelOf(onModerate);
    setStocks(0.5, 0.4);
    const off = await modelOf(onModerate);
    setStocks(0.6, 0.4);
    expect(before.mix[0]!.allocations[stocks]).toBeCloseTo(0.6);
    expect(after.mix[0]!.allocations[stocks]).toBeCloseTo(0.7);
    expect(after.mixIssue).toBe("none");
    expect(off.mixIssue).toBe("off_100");
  });

  it("no growth choice, or one this version doesn't know: no mix and no rates, never Balanced", async () => {
    const unanswered = await modelOf(profile("GM Unanswered", null));
    const unknown = await modelOf(profile("GM Unknown", "balanced"));
    for (const m of [unanswered, unknown]) {
      expect(m).toMatchObject({
        growthChoice: null,
        label: "Not chosen yet",
        mix: [],
        mixIssue: "no_choice",
        source: null,
      });
      expect(planGrowth(m, plan, INFLATION)).toEqual({
        rates: [],
        notConfigured: "no_growth_choice",
      });
    }
    expect(unanswered.unreadable).toEqual([]);
    expect(unknown.unreadable).toEqual([
      'This profile\'s growth choice "balanced" is not one this version knows. Choose one again.',
    ]);
  });

  it("no profile: Balanced", async () => {
    const m = await modelOf(null);
    expect(m).toMatchObject({ profileId: null, growthChoice: "default" });
    expect(m.unreadable).toEqual([]);
    expect(m.mix[0]!.allocations[stocks]).toBeCloseTo(0.6);
  });

  it("a system glide path with no row can't run", async () => {
    const id = profile("GM Conservative", "conservative");
    const m = await modelOf(id);
    expect(m.found).toBe(false);
    expect(m.notConfigured).toBe("no_presets");
    expect(m.mixIssue).toBe("no_rows");
  });

  it("names what is wrong with a Custom mix", async () => {
    const none = profile("GM Empty custom", "custom");
    expect((await modelOf(none)).mixIssue).toBe("no_rows");
    const gone = ctx.db
      .insert(sqlite.assetClassParams)
      .values({
        name: "Growth Gone",
        meanReturn: "0.05",
        stdDev: "0.1",
        isActive: false,
      })
      .returning()
      .get().id;
    const withGone = profile("GM Gone custom", "custom");
    ctx.db
      .insert(sqlite.retirementProfileGlidePaths)
      .values([
        {
          profileId: withGone,
          age: 40,
          assetClassId: stocks,
          allocation: "0.5",
        },
        { profileId: withGone, age: 40, assetClassId: gone, allocation: "0.5" },
      ])
      .run();
    expect((await modelOf(withGone)).mixIssue).toBe("gone_class");
  });

  it("household changes apply to every glide path alike", async () => {
    ctx.db
      .insert(sqlite.appSettings)
      .values([
        {
          key: "mc_asset_class_overrides",
          value: [{ id: stocks, meanReturn: 0.1 }],
        },
        { key: "mc_inflation_overrides", value: { stdDev: 0.02 } },
        {
          key: "mc_custom_clamp_bounds",
          value: { returnClampMin: -0.4, returnClampMax: 0.8 },
        },
      ])
      .run();
    for (const id of [onModerate, onCustom]) {
      const m = await modelOf(id);
      expect(m.assetClasses.find((c) => c.id === stocks)!.meanReturn).toBe(0.1);
      expect(m.dbAssetClasses.find((c) => c.id === stocks)!.storedReturn).toBe(
        0.09,
      );
      expect(m.inflationRisk.stdDev).toBe(0.02);
      expect([m.returnClampMin, m.returnClampMax]).toEqual([-0.4, 0.8]);
    }
    ctx.db
      .delete(sqlite.appSettings)
      .where(eq(sqlite.appSettings.key, "mc_asset_class_overrides"))
      .run();
    ctx.db
      .delete(sqlite.appSettings)
      .where(eq(sqlite.appSettings.key, "mc_inflation_overrides"))
      .run();
    ctx.db
      .delete(sqlite.appSettings)
      .where(eq(sqlite.appSettings.key, "mc_custom_clamp_bounds"))
      .run();
  });

  it("sim/GR1 [SIM-31] on a mix, the plan grows at what the mix compounds at, the plan's inflation included", async () => {
    // 60% at a 9% mean and 16% swings, 40% at 4% and 5%, uncorrelated: a 7% mean, variance
    // .36 × .0256 + .16 × .0025 = .009616. It compounds at 1.07 ÷ √(1 + .009616 ÷ 1.07²) − 1 =
    // 6.55347% above inflation; 1.0655347 × 1.03 − 1 = 9.75007%.
    const { rates, notConfigured } = planGrowth(
      await modelOf(onModerate),
      plan,
      INFLATION,
    );
    expect(notConfigured).toBeNull();
    expect(rates[0]!.rate).toBeCloseTo(0.0975007, 6);
    // One more point of inflation is one more point of growth: 1.0655347 × 1.04 − 1.
    const higher = planGrowth(await modelOf(onModerate), plan, 0.04);
    expect(higher.rates[0]!.rate).toBeCloseTo(0.1081561, 6);
    // Another profile's mix grows at its own rate.
    const other = planGrowth(await modelOf(onCustom), plan, INFLATION);
    expect(other.rates[0]!.rate).toBeLessThan(rates[0]!.rate);
  });

  it("a mix that can't be used stops the plan with the Simulation's own reason; Money Guy's rates don't need one", async () => {
    const none = await modelOf(profile("GM None", "custom"));
    expect(none.notConfigured).toBe("no_glide_path");
    expect(planGrowth(none, plan, INFLATION)).toEqual({
      rates: [],
      notConfigured: "no_glide_path",
    });
    const moneyGuy = {
      ...(await modelOf(profile("GM Money Guy", "moneyGuy"))),
      notConfigured: "no_glide_path" as const,
    };
    const grown = planGrowth(moneyGuy, plan, INFLATION);
    expect(grown.notConfigured).toBeNull();
    expect(grown.rates.length).toBeGreaterThan(0);
  });

  it("Money Guy's rates slide to 5.5% at the plan's retirement age, whatever inflation is", async () => {
    const m = await modelOf(profile("GM Money Guy rates", "moneyGuy"));
    const { rates } = planGrowth(m, plan, INFLATION);
    // Retiring at 60 (2046): 7.75% at 40, one row a year, 5.5% from 60.
    expect(rates).toHaveLength(21);
    expect(rates[0]).toEqual({ label: "Age 40", rate: 0.0775 });
    expect(rates[10]).toEqual({ label: "Age 50", rate: 0.06625 });
    expect(rates.at(-1)).toEqual({ label: "Age 60", rate: 0.055 });
    expect(planGrowth(m, plan, 0.05).rates).toEqual(rates);
    // Retiring at 65 the same profile reads 8.0% today.
    const at65 = { ...plan, retirementYear: 2051 };
    expect(planGrowth(m, at65, INFLATION).rates[0]).toEqual({
      label: "Age 40",
      rate: 0.08,
    });
    // Already retired: the floor row, 5.5%.
    const retired = { ...plan, retirementYear: 2020 };
    expect(planGrowth(m, retired, INFLATION).rates).toEqual([
      { label: "Age 34", rate: 0.055 },
    ]);
  });
});
