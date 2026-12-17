/**
 * What a glide path means by its key, one definition: its system rows, the household's clamp,
 * and no market tweak. A run's asset-class changes beat the household's saved ones, which beat
 * the stored table.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createTestCallerFor } from "./setup";
import { clearSimulationPresets } from "../helpers/db-harness";
import * as sqlite from "@/lib/db/schema-sqlite";
import { presetOf } from "@/server/services/simulation/simulation-preset";
import { applyAssetClassOverrides } from "@/server/services/simulation/household-assumptions";
import { loadGrowthModel } from "@/server/services/simulation/growth-model";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";

const createTestCaller = createTestCallerFor({});

describe("glide paths by key", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let stocks: number;
  let bonds: number;
  const classes = () => [
    { id: stocks, name: "Stocks", meanReturn: 0.1, stdDev: 0.2 },
    { id: bonds, name: "Bonds", meanReturn: 0.04, stdDev: 0.05 },
  ];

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
    // Stored market tweaks no reader may apply.
    const def = db
      .insert(sqlite.simulationPresets)
      .values({
        key: "default",
        label: "default",
        description: "default",
        returnMultiplier: "0.5",
        volMultiplier: "1.5",
        inflationMean: "0.03",
        inflationStdDev: "0.01",
        defaultTrials: 1000,
        returnClampMin: "-0.4",
        returnClampMax: "0.5",
      })
      .returning()
      .get().id;
    db.insert(sqlite.simulationPresetGlidePaths)
      .values([
        { presetId: def, age: 60, assetClassId: stocks, allocation: "0.6" },
        { presetId: def, age: 60, assetClassId: bonds, allocation: "0.4" },
      ])
      .run();
    db.insert(sqlite.simulationPresetReturnOverrides)
      .values({ presetId: def, assetClassId: stocks, meanReturn: "0.06" })
      .run();
    db.insert(sqlite.glidePathAllocations)
      .values([
        { age: 60, assetClassId: stocks, allocation: "0.3" },
        { age: 60, assetClassId: bonds, allocation: "0.7" },
      ])
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("a system glide path: its own rows and the household's clamp, whatever its stored tweaks", async () => {
    const p = presetOf(
      await loadGrowthModel(ctx.rawDb, null, undefined, "default"),
    );
    expect(p.found).toBe(true);
    expect(p.glidePath[0]!.allocations[stocks]).toBeCloseTo(0.6);
    expect([p.returnClampMin, p.returnClampMax]).toEqual([-0.5, 1]);
    const inputs = simulationInputsOf(
      await loadGrowthModel(ctx.rawDb, null, undefined, "default"),
    );
    const s = inputs.mcAssetClasses.find((c) => c.id === stocks)!;
    expect(s).toMatchObject({ meanReturn: 0.07, stdDev: 0.15 });
    expect(inputs.effectiveInflationRisk.stdDev).toBe(0.012);
  });

  it("Custom by its key has no rows without a profile, and never the retired household table", async () => {
    const p = presetOf(
      await loadGrowthModel(ctx.rawDb, null, undefined, "custom"),
    );
    expect(p.found).toBe(true);
    expect(p.glidePath).toEqual([]);
  });

  it("a glide path the database lacks isn't found, and never borrows another's mix", async () => {
    for (const key of ["aggressive", "conservative"] as const) {
      const p = presetOf(
        await loadGrowthModel(ctx.rawDb, null, undefined, key),
      );
      expect(p.found, key).toBe(false);
      expect(p.glidePath, key).toEqual([]);
    }
  });

  it("a glide path's name is Ledgr's for its key, whatever name its row stores", async () => {
    const name = async (
      key: "aggressive" | "default" | "conservative" | "custom",
    ) => (await loadGrowthModel(ctx.rawDb, null, undefined, key)).label;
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
    expect(applyAssetClassOverrides(classes(), [])[0]!.meanReturn).toBe(0.1);
  });

  it("the glide-path check reads the profile's mix (Moderate with no profile), not the retired table", async () => {
    const { classBucketRows } = await fetchRetirementData(ctx.rawDb);
    const { mix } = await loadGrowthModel(ctx.rawDb, null);
    expect(
      computeCurrentStockAllocationPercent({ mix, classBucketRows }, 60),
    ).toBeCloseTo(60, 1);
  });
});
