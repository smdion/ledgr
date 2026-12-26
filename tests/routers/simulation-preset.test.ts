/**
 * What a glide path means by its key, one definition: its system rows and the household's
 * clamp. A run's asset-class changes beat the household's saved ones, which beat
 * the stored table.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createTestCallerFor } from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import { presetOf } from "@/server/services/simulation/simulation-preset";
import {
  applyAssetClassOverrides,
  withCompoundedReturn,
} from "@/server/services/simulation/household-assumptions";
import { loadGrowthModel } from "@/server/services/simulation/growth-model";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { arithmeticMean, geometricMean } from "@/lib/pure/simulation/random";
import { assetClassOverrideSchema } from "@/lib/db/shapes/asset-class-override";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";

const createTestCaller = createTestCallerFor({});

describe("glide paths by key", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  const classes = (kind: "arithmetic" | "compounded" = "arithmetic") =>
    [
      { id: stocks, name: "Stocks", storedReturn: 0.1, stdDev: 0.2 },
      { id: bonds, name: "Bonds", storedReturn: 0.04, stdDev: 0.05 },
    ].map((c) => ({ ...c, kind, ownFigures: true }));

  beforeAll(async () => {
    ctx = await createTestCaller();
    const db = ctx.db;
    clearSimulationPresets(db);
    const cls = (name: string) =>
      db
        .insert(sqlite.assetClassParams)
        .values({ name, meanReturn: "0.07", stdDev: "0.15" })
        .returning()
        .get().id;
    stocks = cls("Preset Stocks");
    bonds = cls("Preset Bonds");
    db.insert(sqlite.assetClassBuckets)
      .values([
        { bucket: "us_equity", assetClassId: stocks },
        { bucket: "us_bond", assetClassId: bonds },
      ])
      .run();
    const def = db
      .insert(sqlite.simulationPresets)
      .values({ key: "default", label: "default" })
      .returning()
      .get().id;
    db.insert(sqlite.simulationPresetGlidePaths)
      .values([
        { presetId: def, age: 60, assetClassId: stocks, allocation: "0.6" },
        { presetId: def, age: 60, assetClassId: bonds, allocation: "0.4" },
      ])
      .run();
    db.insert(sqlite.glidePathAllocations)
      .values([
        { age: 60, assetClassId: stocks, allocation: "0.3" },
        { age: 60, assetClassId: bonds, allocation: "0.7" },
      ])
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("sim/GP1 [SIM-16] a system glide path: its own rows, the household's clamp and the table's figures", async () => {
    const p = presetOf(
      await loadGrowthModel(ctx.rawDb, null, 65, undefined, "default"),
    );
    expect(p.found).toBe(true);
    expect(p.glidePath[0]!.allocations[stocks]).toBeCloseTo(0.6);
    expect([p.returnClampMin, p.returnClampMax]).toEqual([-0.5, 1]);
    const inputs = simulationInputsOf(
      await loadGrowthModel(ctx.rawDb, null, 65, undefined, "default"),
    );
    const s = inputs.mcAssetClasses.find((c) => c.id === stocks)!;
    expect(s).toMatchObject({ meanReturn: 0.07, stdDev: 0.15 });
    expect(inputs.effectiveInflationRisk.stdDev).toBe(0.012);
  });

  it("Custom by its key has no rows without a profile, and never the retired household table", async () => {
    const p = presetOf(
      await loadGrowthModel(ctx.rawDb, null, 65, undefined, "custom"),
    );
    expect(p.found).toBe(true);
    expect(p.glidePath).toEqual([]);
  });

  it("a glide path the database lacks isn't found, and never borrows another's mix", async () => {
    for (const key of ["aggressive", "conservative"] as const) {
      const p = presetOf(
        await loadGrowthModel(ctx.rawDb, null, 65, undefined, key),
      );
      expect(p.found, key).toBe(false);
      expect(p.glidePath, key).toEqual([]);
    }
  });

  it("a glide path's name is Ledgr's for its key, whatever name its row stores", async () => {
    const name = async (
      key: "aggressive" | "default" | "conservative" | "custom",
    ) => (await loadGrowthModel(ctx.rawDb, null, 65, undefined, key)).label;
    // The row above stores "default" as its name; a stored name is never shown.
    expect(await name("default")).toBe("Balanced");
    expect(await name("conservative")).toBe("Fewer stocks");
    expect(await name("aggressive")).toBe("More stocks");
    expect(await name("custom")).toBe("Custom");
  });

  it("a run's change beats the saved one, which beats the table", () => {
    const saved = [
      { id: stocks, meanReturn: 0.08 },
      { id: bonds, meanReturn: 0.03 },
    ];
    const [s, b] = applyAssetClassOverrides(classes(), saved, [
      { id: stocks, meanReturn: 0.09 },
    ]);
    expect(s!.meanReturn).toBe(0.09);
    expect(b!.meanReturn).toBe(0.03);
    expect(applyAssetClassOverrides(classes())[0]!.meanReturn).toBe(0.1);
  });

  it("a compounded return reaches the engine as the mean that compounds at it, at the volatility in effect", () => {
    const compounds = (c: { meanReturn: number; stdDev: number }) =>
      geometricMean(c.meanReturn, c.stdDev);
    const [plain] = applyAssetClassOverrides(classes("compounded"));
    expect(plain!.meanReturn).toBeGreaterThan(0.1);
    expect(compounds(plain!)).toBeCloseTo(0.1, 12);
    const [wider] = applyAssetClassOverrides(classes("compounded"), [
      { id: stocks, stdDev: 0.3 },
    ]);
    expect(wider!.stdDev).toBe(0.3);
    expect(wider!.meanReturn).toBeGreaterThan(plain!.meanReturn);
    expect(compounds(wider!)).toBeCloseTo(0.1, 12);
  });

  it("a saved return is the rate the class compounds at, or the average an older version saved", () => {
    for (const kind of ["arithmetic", "compounded"] as const) {
      const run = (own: { compoundedReturn?: number; meanReturn?: number }) =>
        applyAssetClassOverrides(classes(kind), [{ id: stocks, ...own }])[0]!;
      const typed = run({ compoundedReturn: 0.07 });
      expect(geometricMean(typed.meanReturn, typed.stdDev)).toBeCloseTo(
        0.07,
        12,
      );
      expect(run({ meanReturn: 0.07 }).meanReturn).toBe(0.07);
    }
  });

  it("a class's shown return is above inflation, with the plan's inflation beside it", () => {
    const shown = withCompoundedReturn(
      { meanReturn: arithmeticMean(0.05, 0.15), stdDev: 0.15 },
      0.03,
    );
    expect(shown.compoundedReturn).toBeCloseTo(0.05, 12);
    // (1 + 5%) × (1 + 3%) − 1
    expect(shown.compoundedWithInflation).toBeCloseTo(0.0815, 12);
  });

  it("a save refuses one class with both returns", () => {
    const both = { id: 1, compoundedReturn: 0.06, meanReturn: 0.07 };
    expect(assetClassOverrideSchema.safeParse(both).success).toBe(false);
  });

  it("the glide-path check reads the profile's mix (Moderate with no profile), not the retired table", async () => {
    const { classBucketRows } = await fetchRetirementData(ctx.rawDb);
    const { mix } = await loadGrowthModel(ctx.rawDb, null, 65);
    expect(
      computeCurrentStockAllocationPercent({ mix, classBucketRows }, 60),
    ).toBeCloseTo(60, 1);
  });
});
