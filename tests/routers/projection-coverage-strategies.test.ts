/**
 * Projection router coverage: the withdrawal strategies.
 * computeStrategyComparison and its cache, and computeStrategyAnalysis with
 * its "retire 2 years later" lever.
 */
import "./setup-mocks";
import {
  mcRuns,
  fewTrialsForCacheTests,
  cannedSimulation,
} from "./projection-coverage-mocks";
import { vi, describe, it, expect, assert } from "vitest";
import { seedSnapshot, seedActiveContributions, adminSession } from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSimulationPresets } from "../helpers/db-harness";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import { ruleRateAtAge } from "@/lib/pure/simulation/growth-rule";
import { interpolateAllocations } from "@/lib/pure/simulation/random";
import * as simpleTaxModule from "@/lib/pure/tax/simple-tax-mode";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import {
  createTestCaller,
  setRetirementBudget,
  seedAssetClasses,
  seedCorrelations,
  seedGlidePath,
  type Caller,
} from "./projection-coverage-helpers";

// ---------------------------------------------------------------------------
// computeStrategyComparison
// ---------------------------------------------------------------------------

describe("projection router — computeStrategyComparison", () => {
  fewTrialsForCacheTests();
  type Comparison = Awaited<
    ReturnType<Caller["projection"]["computeStrategyComparison"]>
  >;
  const fixedOf = (c: Comparison) =>
    c.strategies.find((st) => st.strategy === "fixed")!;

  it("returns empty strategies when no retirement data exists", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeStrategyComparison();
      expect(response.strategies).toEqual([]);
      expect(response.activeStrategy).toBeNull();
    });
  });

  it("returns strategy comparison with seeded data (no MC data)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      clearSimulationPresets(db);

      const response = await caller.projection.computeStrategyComparison();

      // The full comparison, not the empty early return.
      assert("retirementAge" in response);
      expect(response.strategies.length).toBeGreaterThan(0);
      expect(response.activeStrategy).toBe("fixed");
      expect(response.retirementAge).toBe(65);

      for (const strat of response.strategies) {
        expect(strat.label).not.toBe("");
        expect(strat).not.toHaveProperty("sustainableWithdrawal");
        expect(strat.minAnnualWithdrawal).toBeLessThanOrEqual(
          strat.avgAnnualWithdrawal,
        );
        expect(strat.avgAnnualWithdrawal).toBeLessThanOrEqual(
          strat.maxAnnualWithdrawal,
        );
        expect(strat.yearByYear.length).toBeGreaterThan(0);
        // Without MC data, successRate should be null
        expect(strat.successRate).toBeNull();
      }
    });
  });

  it("returns strategy comparison with MC success rates when asset data exists", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeStrategyComparison();

      expect(response.strategies.length).toBeGreaterThan(0);
      // With MC data, at least some strategies should have a non-null successRate
      const hasSuccess = response.strategies.some(
        (s: { successRate: number | null }) => s.successRate !== null,
      );
      expect(hasSuccess).toBe(true);
    });
  });

  it("strategy comparison with expense overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      // year1Withdrawal comes from the deterministic projection: no
      // simulation needs to run.
      clearSimulationPresets(db);

      const base = await caller.projection.computeStrategyComparison();
      setRetirementBudget(db, 45000);
      const response = await caller.projection.computeStrategyComparison({
        selection: {
          accumulationBudget: { annualExpenses: 60000 },
        },
      });

      expect(fixedOf(response).year1Withdrawal).not.toBe(
        fixedOf(base).year1Withdrawal,
      );
    });
  });

  it("strategy comparison with snapshot override", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { perfAcctId, snapId } = seedFullProjectionData(db);
      // endRetirementBalance comes from the deterministic projection: no
      // simulation needs to run.
      clearSimulationPresets(db);

      // A newer $300k snapshot is the default; snapshotId picks the $100k one.
      seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfAcctId,
          amount: "300000",
          taxType: "preTax",
        },
      ]);

      const latest = await caller.projection.computeStrategyComparison();
      const older = await caller.projection.computeStrategyComparison({
        snapshotId: snapId,
      });

      expect(fixedOf(older).endRetirementBalance).toBeLessThan(
        fixedOf(latest).endRetirementBalance,
      );
      // Today's dollars start at the as-of year, the snapshot's, not the clock's.
      assert("planStart" in latest);
      expect(latest.planStart.year).toBe(2025);
    });
  });

  it("a newly saved Changes by year row reaches the comparison (no stale cache hit)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedActiveContributions(db, "20");
      // endRetirementBalance comes from the deterministic projection: no
      // simulation needs to run.
      clearSimulationPresets(db);
      const fixedEnd = async () =>
        (await caller.projection.computeStrategyComparison()).strategies.find(
          (st) => st.strategy === "fixed",
        )!.endRetirementBalance;
      const before = await fixedEnd();
      await caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        overrides: [
          { year: new Date().getFullYear() + 2, contributionRate: 0 },
        ],
      });
      expect(await fixedEnd()).toBeLessThan(before);
    });
  });
});

// ---------------------------------------------------------------------------
// computeStrategyComparison — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeStrategyComparison cache", () => {
  cannedSimulation();

  it("a second identical call is served from cache (same result, one cache row)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const first = await caller.projection.computeStrategyComparison();
      const runsAfterFirst = mcRuns.count;
      const second = await caller.projection.computeStrategyComparison();

      expect(second).toEqual(first);
      // The hit ran no simulation at all.
      expect(runsAfterFirst).toBeGreaterThan(0);
      expect(mcRuns.count).toBe(runsAfterFirst);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    });
  });

  it("a changed input misses the cache and computes fresh (different hash rows)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      await caller.projection.computeStrategyComparison();
      await caller.projection.computeStrategyComparison({
        selection: { accumulationBudget: { annualExpenses: 45000 } },
      });

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    });
  });

  it("in Simple, a change to the Simple input alone misses the cache, and the response names its run", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    const real = simpleTaxModule.toSimpleTaxMode;
    const spy = vi.spyOn(simpleTaxModule, "toSimpleTaxMode");
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });

      const first = await caller.projection.computeStrategyComparison();
      assert("run" in first);
      expect(first.run).toEqual({ taxMode: "simple" });
      // The plan's own input is unchanged; only Simple's pot is $1,000 larger.
      spy.mockImplementation((input, parts) =>
        real(input, {
          ...parts,
          retirementBuckets: {
            ...parts.retirementBuckets,
            preTax: parts.retirementBuckets.preTax + 1000,
          },
        }),
      );
      await caller.projection.computeStrategyComparison();

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });

  it("forceRefresh bypasses an existing cache hit and recomputes", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const runsAtStart = mcRuns.count;
      await caller.projection.computeStrategyComparison();
      const before = db.select().from(schema.projectionCache).all();
      expect(before).toHaveLength(1);
      const runsBefore = mcRuns.count;
      expect(runsBefore).toBeGreaterThan(runsAtStart);

      await caller.projection.computeStrategyComparison({
        forceRefresh: true,
      });

      const after = db.select().from(schema.projectionCache).all();
      expect(after).toHaveLength(1);
      // The refresh ran every strategy's simulation again.
      expect(mcRuns.count - runsBefore).toBe(runsBefore - runsAtStart);
    });
  });

  // The key hashes the resolved decumulation defaults, so a saved routing
  // mode is part of it.
  it("changing withdrawalRoutingMode invalidates the cache", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      await caller.projection.computeStrategyComparison();
      db.update(schema.retirementSettings)
        .set({ withdrawalRoutingMode: "waterfall" })
        .run();
      await caller.projection.computeStrategyComparison();

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    });
  });

  // buildDecumulationDefaults reads the saved RMD, QCD and discretionary
  // order settings, and the key hashes them.
  it("changing discretionaryWithdrawalOrder invalidates the cache", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      await caller.projection.computeStrategyComparison();
      db.update(schema.retirementSettings)
        .set({ discretionaryWithdrawalOrder: "brokerage_first" })
        .run();
      await caller.projection.computeStrategyComparison();

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    });
  });

  // Persisted `withdrawal_order` — now read via buildDecumulationDefaults
  // (no client override sent by this procedure) and folded into the hashed
  // `decumulationDefaults`, so a change to the household's saved order must
  // invalidate the comparison cache the same way.
  it("changing the persisted withdrawalOrder invalidates the cache", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      await caller.projection.computeStrategyComparison();
      db.update(schema.retirementSettings)
        .set({ withdrawalOrder: ["brokerage", "401k", "403b", "ira", "hsa"] })
        .run();
      await caller.projection.computeStrategyComparison();

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    });
  });
});

// ---------------------------------------------------------------------------
// computeStrategyAnalysis
// ---------------------------------------------------------------------------

describe("projection router — computeStrategyAnalysis", () => {
  it("returns empty recommendations when no retirement data exists", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeStrategyAnalysis();
      expect(response.baseline).toBeNull();
      expect(response.recommendations).toEqual([]);
      expect(response.strategyLabel).toBe("");
    });
  });

  it("returns empty when no MC data (no asset classes/glide path)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      // No asset classes or glide path
      clearSimulationPresets(db);
      const response = await caller.projection.computeStrategyAnalysis();
      expect(response.baseline).toBeNull();
      expect(response.recommendations).toEqual([]);
    });
  });

  it("runs analysis with MC data and returns recommendations", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedGlidePath(db);
      seedCorrelations(db);

      const response = await caller.projection.computeStrategyAnalysis();

      expect(response.baseline).not.toBeNull();
      expect(response.baseline!.successRate).toBeGreaterThanOrEqual(0);
      expect(response.baseline!.successRate).toBeLessThanOrEqual(1);
      expect(response.baseline!.stabilityRate).toBeGreaterThanOrEqual(0);
      expect(response.baseline!.stabilityRate).toBeLessThanOrEqual(1);
      expect(response.diagnosis).toBeTruthy();
      expect(response.strategyLabel).toBeTruthy();

      // Recommendations shape (may be empty if plan is already optimal)
      for (const rec of response.recommendations) {
        expect(rec).toHaveProperty("label");
      }
    });
  });

  it("runs analysis for a dynamic strategy with lever params", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedGlidePath(db);
      seedCorrelations(db);

      // Switch strategy to guyton_klinger
      db.update(schema.retirementSettings)
        .set({ withdrawalStrategy: "guyton_klinger" })
        .run();

      const response = await caller.projection.computeStrategyAnalysis();

      expect(response.baseline).not.toBeNull();
      expect(response.strategyLabel).toBe("Guardrails (Guyton-Klinger)");
      // G-K has levers on decreasePercent/increasePercent — analyzer should find applicable levers
      expect(response.diagnosis).toBeTruthy();
    });
  });

  /** The baseline run's engine input and the "retire 2 years later" run's. */
  async function retireLaterRuns(
    caller: Caller,
    db: BetterSQLite3Database<typeof sqliteSchema>,
    pick: { emptyTable: boolean },
  ) {
    seedAssetClasses(db);
    seedGlidePath(db);
    seedCorrelations(db);
    if (pick.emptyTable) db.delete(schema.returnRateTable).run();
    mcRuns.engineInputs = [];
    // The lever runs whether or not it ranks as a recommendation.
    const response = await caller.projection.computeStrategyAnalysis();
    expect(response.baseline).not.toBeNull();
    const base = mcRuns.engineInputs[0]!;
    const later = mcRuns.engineInputs.find(
      (i) => i.retirementYear === base.retirementYear + 2,
    );
    assert(later);
    return { base, later };
  }

  const ageOf = (label: string) => Number(label.replace("Age ", ""));

  it("retire later on the growth rule: the rates slide to 5.5% at the later age", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const { base, later } = await retireLaterRuns(caller, db, {
        emptyTable: true,
      });
      const rule = shippedGrowthRates();
      expect(base.returnRates.at(-1)).toEqual({ label: "Age 65", rate: 0.055 });
      expect(later.returnRates.at(-1)).toEqual({
        label: "Age 67",
        rate: 0.055,
      });
      for (const { label, rate } of later.returnRates)
        expect(rate).toBe(ruleRateAtAge(rule, 67, ageOf(label)));
      expect(later.stockShareByAge).toEqual(base.stockShareByAge);
    });
  });

  it("retire later on a published mix: the draws and VPW's stock share take the later plan's mix", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      mcRuns.engineInputs = [];
      mcRuns.glidePaths = [];
      expect(
        (await caller.projection.computeStrategyAnalysis()).baseline,
      ).not.toBeNull();
      const [base] = mcRuns.engineInputs;
      const i = mcRuns.engineInputs.findIndex(
        (run) => run.retirementYear === base!.retirementYear + 2,
      );
      assert(i > 0);
      const stockIds = db
        .select()
        .from(schema.assetClassParams)
        .all()
        .filter((c) => c.name.endsWith("Equities"))
        .map((c) => c.id);
      const stocksAt = (run: number, age: number) => {
        const at = interpolateAllocations(mcRuns.glidePaths[run]!, age);
        return stockIds.reduce((sum, id) => sum + (at[id] ?? 0), 0);
      };
      // Balanced holds 50% at the plan's retirement age: 65, then 67. At 65 the later plan is 2 of
      // the 5 years from 60% to 50% away, so 54%.
      expect(stocksAt(0, 65)).toBeCloseTo(0.5, 9);
      expect(stocksAt(i, 67)).toBeCloseTo(0.5, 9);
      expect(stocksAt(i, 65)).toBeCloseTo(0.54, 9);
      expect(base!.stockShareByAge![65]).toBeCloseTo(0.5, 9);
      expect(mcRuns.engineInputs[i]!.stockShareByAge![65]).toBeCloseTo(0.54, 9);
    });
  });

  it("retire later on a typed table: the same rates", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const { base, later } = await retireLaterRuns(caller, db, {
        emptyTable: false,
      });
      expect(later.returnRates).toEqual(base.returnRates);
      expect(later.stockShareByAge).toEqual(base.stockShareByAge);
    });
  });
});
