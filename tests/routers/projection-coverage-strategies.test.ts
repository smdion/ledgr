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
import {
  seedSnapshot,
  seedActiveContributions,
  adminSession,
  firstRetirementProfileId,
} from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSimulationPresets } from "../helpers/db-harness";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import { interpolateAllocations } from "@/lib/pure/simulation/random";
import { calculateProjection } from "@/lib/pure/engine";
import * as simpleTaxModule from "@/lib/pure/tax/simple-tax-mode";
import {
  createTestCaller,
  setRetirementBudget,
  seedAssetClasses,
  seedCorrelations,
  seedGlidePath,
  setProfileGrowth,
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

  it("says why when the profile's mix is missing: neither the plan nor the Simulation runs", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      const response = await caller.projection.computeStrategyComparison();
      expect(response).toMatchObject({
        strategies: [],
        notConfigured: "no_presets",
      });
    });
  });

  it("returns strategy comparison with seeded data", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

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

  it("a strategy's row is what changing to it gives, the Social Security choice carried along", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedFullProjectionData(db);
      const profileId = db.select().from(schema.retirementProfiles).get()!.id;
      const change = (
        edit: Partial<
          Parameters<typeof caller.retirement.retirementSettings.upsert>[0]
        >,
      ) =>
        caller.retirement.retirementSettings.upsert({
          personId,
          profileId,
          ...edit,
        });
      const endowment = async () => {
        const { strategies } =
          await caller.projection.computeStrategyComparison();
        const row = strategies.find((s) => s.strategy === "endowment")!;
        return row.yearByYear.map((y) => y.withdrawal);
      };
      await change({
        withdrawalStrategy: "constant_percentage",
        ssInAmount: false,
      });
      const onTop = await endowment();
      await change({ ssInAmount: true });
      const compared = await endowment();
      await change({ withdrawalStrategy: "endowment" });
      expect(await endowment()).toEqual(compared);
      expect(compared).not.toEqual(onTop);
    });
  });

  it("strategy comparison with expense overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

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
      const fixedEnd = async () =>
        (await caller.projection.computeStrategyComparison()).strategies.find(
          (st) => st.strategy === "fixed",
        )!.endRetirementBalance;
      const before = await fixedEnd();
      await caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        profileId: firstRetirementProfileId(db),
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
  /** The comparison's own row and the active strategy's Simulation, which the page's card reads. */
  const ROWS_PER_COMPARISON = 2;

  it("a second identical call is served from cache (same result, no new row)", async () => {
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
      expect(rows).toHaveLength(ROWS_PER_COMPARISON);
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
      expect(rows).toHaveLength(2 * ROWS_PER_COMPARISON);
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
      expect(first.run).toEqual({ numTrials: 1000, taxMode: "simple" });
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
      expect(rows).toHaveLength(2 * ROWS_PER_COMPARISON);
    } finally {
      spy.mockRestore();
      cleanup();
    }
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
      expect(rows).toHaveLength(2 * ROWS_PER_COMPARISON);
    });
  });

  // buildDecumulationDefaults reads the saved RMD settings, and the key
  // hashes them.
  it("changing rmdExcessHandling invalidates the cache", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      await caller.projection.computeStrategyComparison();
      db.update(schema.retirementSettings)
        .set({ rmdExcessHandling: "spend" })
        .run();
      await caller.projection.computeStrategyComparison();

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2 * ROWS_PER_COMPARISON);
    });
  });

  // Persisted `withdrawal_order` is read via buildDecumulationDefaults and
  // folded into the hashed `decumulationDefaults`, so a change to the household's saved order must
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
      expect(rows).toHaveLength(2 * ROWS_PER_COMPARISON);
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
    growthChoice: "default" | "moneyGuy",
  ) {
    seedAssetClasses(db);
    seedGlidePath(db);
    seedCorrelations(db);
    setProfileGrowth(db, { growthChoice });
    mcRuns.engineInputs = [];
    // The lever runs whether or not it ranks as a recommendation.
    const response = await caller.projection.computeStrategyAnalysis();
    expect(response.baseline).not.toBeNull();
    const base = mcRuns.engineInputs[0]!;
    const later = mcRuns.engineInputs.find(
      (i) => i.withdrawalsStartYear === base.withdrawalsStartYear + 2,
    );
    assert(later);
    return { base, later };
  }

  it("retire later on Money Guy: the plan keeps the rate today's age sets, and the drop at 65", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const { base, later } = await retireLaterRuns(caller, db, "moneyGuy");
      // At 35, 8.5% compounded monthly; from 65, 5.5%.
      expect(base.returnRates).toEqual([
        {
          label: "Age 0",
          rate: expect.closeTo((1 + 0.085 / 12) ** 12 - 1, 9),
        },
        {
          label: "Age 65",
          rate: expect.closeTo((1 + 0.055 / 12) ** 12 - 1, 9),
        },
      ]);
      expect(later.returnRates).toEqual(base.returnRates);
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
        (run) => run.withdrawalsStartYear === base!.withdrawalsStartYear + 2,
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

  it("retire later on the household's own version of a mix: the same rates", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const { base, later } = await retireLaterRuns(caller, db, "default");
      expect(later.returnRates).toEqual(base.returnRates);
      expect(later.stockShareByAge).toEqual(base.stockShareByAge);
    });
  });

  it("claim 3 years later, one person: nothing at 67, and 24% more from 70", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db, {
        filingStatus: "Single",
        salaryAnnualIncrease: "0",
      });
      // More than the plan can pay: the claim-later lever is tried only on a plan that falls short.
      setRetirementBudget(db, 500_000);
      mcRuns.engineInputs = [];
      const response = await caller.projection.computeStrategyAnalysis();
      expect(response.diagnosis).toBe("survival");
      const base = mcRuns.engineInputs[0]!;
      const later = mcRuns.engineInputs.find(
        (i) => i.socialSecurityEntries[0]?.startAge === 70,
      );
      assert(later);
      /** What a year at `age` pays, in today's dollars. */
      const paidAt = (input: typeof base, age: number) => {
        const year = calculateProjection(input).projectionByYear.find(
          (y) => y.age === age,
        );
        assert(year?.phase === "decumulation");
        return year.ssIncome / year.priceLevel;
      };
      // $2,500 a month at 67, their full retirement age; 8% more for each year waited (42 USC 402(w)).
      expect(paidAt(base, 68)).toBeCloseTo(30_000, 0);
      expect(paidAt(later, 68)).toBe(0);
      expect(paidAt(base, 71)).toBeCloseTo(30_000, 0);
      expect(paidAt(later, 71)).toBeCloseTo(37_200, 0);
    });
  });
});
