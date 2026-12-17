/**
 * A profile's growth model, one definition: its glide path (a system one or its own Custom
 * rows), the growth rate table the Fixed-return plan grows at, and the household-wide
 * assumptions every glide path shares (the centring switch among them).
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestCallerFor } from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import {
  growthAboveShipped,
  growthModelView,
  hasGrowthRate,
  loadGrowthModel,
  mixGrowthRates,
  planGrowthRates,
} from "@/server/services/simulation/growth-model";

const createTestCaller = createTestCallerFor({});

const plan = {
  asOfDate: new Date("2026-06-01T12:00:00"),
  currentAge: 40,
  retirementYear: 2046,
  projectionEndYear: 2056,
};

describe("growth model", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  let moderate: number;
  let aggressive: number;
  let onModerate: number;
  let onCustom: number;
  let otherCustom: number;

  const profile = (name: string, glidePath: string, growth = "table") =>
    ctx.db
      .insert(sqlite.retirementProfiles)
      .values({
        name,
        glidePath: glidePath as "default",
        growth: growth as "table",
      })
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
    db.delete(sqlite.returnRateTable).run();
    const cls = (name: string, meanReturn: string, stdDev: string) =>
      db
        .insert(sqlite.assetClassParams)
        .values({ name, meanReturn, stdDev })
        .returning()
        .get().id;
    stocks = cls("Growth Stocks", "0.09", "0.16");
    bonds = cls("Growth Bonds", "0.04", "0.05");
    // Market tweaks no reader may apply any more.
    const preset = (key: string) =>
      db
        .insert(sqlite.simulationPresets)
        .values({
          key,
          label: key,
          description: key,
          returnMultiplier: "0.5",
          volMultiplier: "1.5",
          inflationMean: "0.03",
          inflationStdDev: "0.02",
          defaultTrials: 1000,
          returnClampMin: "-0.2",
          returnClampMax: "0.3",
        })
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
    db.insert(sqlite.returnRateTable)
      .values([
        { age: 30, rateOfReturn: "0.08" },
        { age: 50, rateOfReturn: "0.06" },
      ])
      .run();
    onModerate = profile("GM Moderate", "default");
    onCustom = profile("GM Custom", "custom");
    otherCustom = profile("GM Other custom", "custom");
    customMix(onCustom, 0.3);
    customMix(otherCustom, 0.2);
  });
  afterAll(() => ctx.cleanup());

  it("a system glide path: its own rows, and no market tweak reaches the classes, the spread or the clamp", async () => {
    const m = await loadGrowthModel(ctx.rawDb, onModerate);
    expect(m.glidePath).toBe("default");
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
    const m = await loadGrowthModel(ctx.rawDb, onCustom);
    expect(m.glidePath).toBe("custom");
    expect(m.label).toBe("Custom");
    expect(m.mix[0]!.allocations[stocks]).toBeCloseTo(0.3);
    const other = await loadGrowthModel(ctx.rawDb, otherCustom);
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
    const before = await loadGrowthModel(ctx.rawDb, onModerate);
    setStocks(0.7, 0.3);
    const after = await loadGrowthModel(ctx.rawDb, onModerate);
    setStocks(0.5, 0.4);
    const off = await loadGrowthModel(ctx.rawDb, onModerate);
    setStocks(0.6, 0.4);
    expect(before.mix[0]!.allocations[stocks]).toBeCloseTo(0.6);
    expect(after.mix[0]!.allocations[stocks]).toBeCloseTo(0.7);
    expect(after.mixIssue).toBe("none");
    expect(off.mixIssue).toBe("off_100");
  });

  it("a stored key this version doesn't know reads as its default, with a note naming it", async () => {
    // The stored growth column is no longer read, so even a value no version knows says nothing.
    const id = profile("GM Unknown", "balanced", "wild");
    const m = await loadGrowthModel(ctx.rawDb, id);
    expect(m.glidePath).toBe("default");
    expect(m).not.toHaveProperty("growth");
    expect(m.unreadable).toHaveLength(1);
    expect(m.unreadable[0]).toContain("balanced");
  });

  it("no profile: Moderate, with the Simulation not centred", async () => {
    const m = await loadGrowthModel(ctx.rawDb, null);
    expect(m).toMatchObject({
      profileId: null,
      glidePath: "default",
      centreOnRateTable: false,
    });
    expect(m.unreadable).toEqual([]);
    expect(m.mix[0]!.allocations[stocks]).toBeCloseTo(0.6);
  });

  it("a system glide path with no row can't run", async () => {
    const id = profile("GM Conservative", "conservative");
    const m = await loadGrowthModel(ctx.rawDb, id);
    expect(m.found).toBe(false);
    expect(m.notConfigured).toBe("no_presets");
    expect(m.mixIssue).toBe("no_rows");
  });

  it("names what is wrong with a Custom mix", async () => {
    const none = profile("GM Empty custom", "custom");
    expect((await loadGrowthModel(ctx.rawDb, none)).mixIssue).toBe("no_rows");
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
    expect((await loadGrowthModel(ctx.rawDb, withGone)).mixIssue).toBe(
      "gone_class",
    );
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
      const m = await loadGrowthModel(ctx.rawDb, id);
      expect(m.assetClasses.find((c) => c.id === stocks)!.meanReturn).toBe(0.1);
      expect(m.dbAssetClasses.find((c) => c.id === stocks)!.meanReturn).toBe(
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

  it("the centring switch: off by default, on when saved, and off with a note when unreadable", async () => {
    const key = "simulation_centre_on_rate_table";
    const read = () => loadGrowthModel(ctx.rawDb, onModerate);
    expect((await read()).centreOnRateTable).toBe(false);
    ctx.db.insert(sqlite.appSettings).values({ key, value: true }).run();
    expect((await read()).centreOnRateTable).toBe(true);
    // The fixed rates don't move with it.
    expect(planGrowthRates(await read(), plan)).toEqual([
      { label: "Age 30", rate: 0.08 },
      { label: "Age 50", rate: 0.06 },
    ]);
    ctx.db
      .update(sqlite.appSettings)
      .set({ value: "yes" })
      .where(eq(sqlite.appSettings.key, key))
      .run();
    const unreadable = await read();
    expect(unreadable.centreOnRateTable).toBe(false);
    expect(unreadable.unreadable).toEqual([
      expect.stringContaining(
        "centre the Simulation on your growth rate table",
      ),
    ]);
    ctx.db
      .delete(sqlite.appSettings)
      .where(eq(sqlite.appSettings.key, key))
      .run();
  });

  it("growth rates: the Fixed-return plan always grows at the table's rows from today's age, never the mix", async () => {
    const onTable = await loadGrowthModel(ctx.rawDb, onModerate);
    expect(planGrowthRates(onTable, plan)).toEqual([
      { label: "Age 30", rate: 0.08 },
      { label: "Age 50", rate: 0.06 },
    ]);
    // A profile on another mix, even one whose stored growth column says "mix", grows alike.
    const storedMix = profile("GM Stored mix", "custom", "mix");
    customMix(storedMix, 0.3);
    const onMix = await loadGrowthModel(ctx.rawDb, storedMix);
    expect(planGrowthRates(onMix, plan)).toEqual(
      planGrowthRates(onTable, plan),
    );
    // The mix's median rate is still there for the Simulation's readers.
    const mixRates = mixGrowthRates(onMix, plan)!;
    expect(mixRates[0]!.label).toBe("Age 40");
    // 30% stocks at 9%, 70% bonds at 4%: the median rate sits between the two classes' means.
    expect(mixRates[0]!.rate).toBeGreaterThan(0.04);
    expect(mixRates[0]!.rate).toBeLessThan(0.09);
  });

  it("growth rates: none when the table has no row at or below today's age; a mix that can't run doesn't stop them", async () => {
    const onTable = await loadGrowthModel(ctx.rawDb, onModerate);
    const young = { ...plan, currentAge: 20 };
    expect(hasGrowthRate(onTable, plan)).toBe(true);
    expect(hasGrowthRate(onTable, young)).toBe(false);
    // The rows after today's age still list, as the plan's payload always listed them.
    expect(planGrowthRates(onTable, young)).toHaveLength(2);
    const noMix = await loadGrowthModel(ctx.rawDb, none());
    expect(hasGrowthRate(noMix, plan)).toBe(true);
    expect(planGrowthRates(noMix, plan)).toHaveLength(2);
    const view = growthModelView(noMix, plan);
    expect(view.mixIssue).toBe("no_rows");
    expect(view.rates).toMatchObject({
      now: { table: "0.080000", mix: null },
      points: [
        { age: 30, rate: "0.080000" },
        { age: 50, rate: "0.060000" },
      ],
    });
    function none() {
      return ctx.db
        .insert(sqlite.retirementProfiles)
        .values({ name: "GM None", glidePath: "custom" })
        .returning()
        .get().id;
    }
  });

  it("fills the wire shape: the table's steps and both rates today", async () => {
    const onTable = await loadGrowthModel(ctx.rawDb, onModerate);
    const tableView = growthModelView(onTable, plan);
    expect(tableView.rates).toMatchObject({
      rateSource: "table",
      now: { table: "0.080000" },
      points: [
        { age: 30, rate: "0.080000" },
        { age: 50, rate: "0.060000" },
      ],
    });
    expect(tableView.rates.now.mix).toMatch(/^0\.\d{6}$/);
  });

  it("checks a typed table against the rule's line for the plan's retirement age, never a glide path's", async () => {
    const onTable = await loadGrowthModel(ctx.rawDb, onModerate);
    // 8% from 30 against the rule retiring at 60: 10% − 20 × 0.1125 = 7.75% at 40.
    expect(growthAboveShipped(onTable, plan)).toEqual({
      age: 40,
      rate: 0.08,
      shipped: 0.0775,
      sourceName: "Money Guy Wealth Multiplier",
    });
    // Retiring at 65 the rule is 8.0% at 40 and 7.9% at 41.
    const at65 = { ...plan, retirementYear: 2051 };
    expect(growthAboveShipped(onTable, at65)).toMatchObject({
      age: 41,
      shipped: 0.079,
    });
  });

  it("an empty table grows at the rule's line, sliding to 5.5% at the plan's retirement age", async () => {
    const onRule = {
      ...(await loadGrowthModel(ctx.rawDb, onModerate)),
      returnTable: [],
    };
    const rates = planGrowthRates(onRule, plan)!;
    // Retiring at 60 (2046): 7.75% at 40, one row a year, 5.5% from 60.
    expect(rates).toHaveLength(21);
    expect(rates[0]).toEqual({ label: "Age 40", rate: 0.0775 });
    expect(rates[10]).toEqual({ label: "Age 50", rate: 0.06625 });
    expect(rates.at(-1)).toEqual({ label: "Age 60", rate: 0.055 });
    // Retiring at 65 the same profile reads 8.0% today.
    const at65 = { ...plan, retirementYear: 2051 };
    expect(planGrowthRates(onRule, at65)![0]).toEqual({
      label: "Age 40",
      rate: 0.08,
    });
    // Already retired: the floor row, 5.5%.
    const retired = { ...plan, retirementYear: 2020 };
    expect(planGrowthRates(onRule, retired)).toEqual([
      { label: "Age 34", rate: 0.055 },
    ]);
    expect(hasGrowthRate(onRule, plan)).toBe(true);
    expect(growthAboveShipped(onRule, plan)).toBeNull();
    expect(growthModelView(onRule, plan).rates).toMatchObject({
      rateSource: "rule",
      now: { table: "0.077500" },
    });
  });
});
