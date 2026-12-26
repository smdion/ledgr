/* eslint-disable no-restricted-syntax -- as unknown as casts required for Drizzle ORM test type coercion */
/**
 * Projection router coverage tests.
 *
 * Targets uncovered procedures: computeProjection (full result path),
 * computeSimulation, and computeStrategyComparison.
 * Supplements projection.test.ts without duplicating its tests.
 */
import "./setup-mocks";
import {
  vi,
  describe,
  it,
  expect,
  assert,
  beforeEach,
  afterEach,
  type MockInstance,
} from "vitest";
import {
  createTestCallerFor,
  seedStandardDataset,
  seedPerformanceAccount,
  seedSnapshot,
  seedContributionProfile,
  seedActiveContributions,
  seedJob,
  seedFirstProfileWithRaise,
  seedAppSetting,
  adminSession,
  createViewerSessionWithPermissions,
} from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import {
  clearSimulationPresets,
  noGrowthRateToday,
} from "../helpers/db-harness";
import { DEFAULT_SIMULATION, type SimulationPresetKey } from "@/lib/constants";
import { defaultDecumulationConfig } from "@/lib/config/account-types";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { ruleRateAtAge } from "@/lib/pure/simulation/growth-rule";
import { interpolateAllocations } from "@/lib/pure/simulation/random";
import * as simpleTaxModule from "@/lib/pure/tax/simple-tax-mode";
import * as engine from "@/lib/pure/engine";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
  retirement: retirementRouter,
});

vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: vi.fn().mockResolvedValue("none"),
  cacheGet: vi.fn().mockResolvedValue(null),
}));

// The simulation runs in-process with a handful of trials instead of on the
// worker thread at full size. These tests check the routers and the
// projection cache, not the simulation's statistics (pure/simulation/
// monte-carlo* and the worker client have their own tests), and a full-size
// run here cost minutes. The real engine still runs, so results are real;
// `mcRuns` counts runs so cache tests can prove a hit doesn't recompute, and
// keeps each run's engine input for the cases that compare a lever's rates.
const mcRuns = vi.hoisted(() => ({
  count: 0,
  /** Each run's asked-for trial count, before the cap below. */
  trialCounts: [] as number[],
  engineInputs: [] as {
    retirementYear: number;
    returnRates: { label: string; rate: number }[];
    stockShareByAge?: Record<number, number>;
  }[],
  glidePaths: [] as {
    age: number;
    allocations: Record<number, number>;
  }[][],
}));
// Blocks that never read a rate's value (the Simulation cache, the strategy
// comparison) run 5 trials (`fewTrialsForCacheTests`); every other case runs 25.
const mcTrialCap = vi.hoisted(() => ({ value: 25 }));
// Blocks that only count runs (`cannedSimulation`) get one stored result per
// test: the first run's, at one trial. A miss still counts as a run.
const mcCanned = vi.hoisted(() => ({
  on: false,
  result: null as unknown,
}));
vi.mock("@/server/services/simulation/monte-carlo-worker-client", async () => {
  const { calculateMonteCarlo } =
    await import("@/lib/pure/simulation/monte-carlo");
  return {
    runMonteCarloOffThread: async (
      input: Parameters<typeof calculateMonteCarlo>[0],
    ) => {
      mcRuns.count++;
      mcRuns.trialCounts.push(input.numTrials);
      mcRuns.engineInputs.push(input.engineInput);
      mcRuns.glidePaths.push(input.glidePath);
      if (mcCanned.on) {
        mcCanned.result ??= calculateMonteCarlo({ ...input, numTrials: 1 });
        return mcCanned.result as ReturnType<typeof calculateMonteCarlo>;
      }
      return calculateMonteCarlo({
        ...input,
        numTrials: Math.min(input.numTrials, mcTrialCap.value),
      });
    },
    getMonteCarloProgress: () => null,
  };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Each seeded person's own retirement values, on their per-person row. */
const PERSON_VALUES = {
  retirementAge: 65,
  endAge: 90,
  socialSecurityMonthly: "2500",
  ssStartAge: 67,
};

/** Every Retirement Profile's Retirement budget set to a typed yearly amount;
 *  settings seeded with no profile first get one, as tag 0027 gives them. */
function setRetirementBudget(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  annualExpenses: number,
) {
  if (db.select().from(schema.retirementProfiles).all().length === 0)
    seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
  db.update(schema.retirementProfiles)
    .set({ retirementBudgetAmount: String(annualExpenses) })
    .run();
}

/** For a describe block that never reads a rate's value: its cases run 5
 *  trials, then back to 25. */
function fewTrialsForCacheTests() {
  beforeEach(() => {
    mcTrialCap.value = 5;
  });
  afterEach(() => {
    mcTrialCap.value = 25;
  });
}

/** For a describe block that reads only run counts, cache rows and run
 *  inputs: each simulation returns one stored result (see `mcCanned`). */
function cannedSimulation() {
  beforeEach(() => {
    mcCanned.on = true;
    mcCanned.result = null;
  });
  afterEach(() => {
    mcCanned.on = false;
    mcCanned.result = null;
  });
}

/** Two asset class rows (in place of the shipped ones) so glide path FK
 *  references work. */
function seedAssetClasses(db: BetterSQLite3Database<typeof sqliteSchema>) {
  clearSimulationPresets(db);
  db.insert(schema.assetClassParams)
    .values({
      id: 1,
      name: "Stocks",
      meanReturn: "0.10",
      stdDev: "0.18",
      sortOrder: 1,
    })
    .run();
  db.insert(schema.assetClassParams)
    .values({
      id: 2,
      name: "Bonds",
      meanReturn: "0.04",
      stdDev: "0.06",
      sortOrder: 2,
    })
    .run();
}

/** Seed asset class correlations. */
function seedCorrelations(db: BetterSQLite3Database<typeof sqliteSchema>) {
  db.insert(schema.assetClassCorrelations)
    .values({ classAId: 1, classBId: 2, correlation: "-0.2" })
    .run();
}

/** The seeded mix by age: 80/20 Stocks/Bonds at 30, 40/60 from 65. */
const SEEDED_MIX = [
  { age: 30, assetClassId: 1, allocation: "0.80" },
  { age: 30, assetClassId: 2, allocation: "0.20" },
  { age: 65, assetClassId: 1, allocation: "0.40" },
  { age: 65, assetClassId: 2, allocation: "0.60" },
];

/** Seed Moderate (the `default` system glide path, where a profile starts) holding the seeded mix. */
function seedGlidePath(db: BetterSQLite3Database<typeof sqliteSchema>) {
  seedDefaultMcPreset(db);
  const moderate = db
    .select({ id: schema.simulationPresets.id })
    .from(schema.simulationPresets)
    .where(eq(schema.simulationPresets.key, "default"))
    .get()!;
  db.insert(schema.simulationPresetGlidePaths)
    .values(SEEDED_MIX.map((row) => ({ presetId: moderate.id, ...row })))
    .run();
}

/** The active Retirement Profile's glide path; a profile is made first when none exists. */
function setProfileGrowth(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  pick: { glidePath: SimulationPresetKey },
): number {
  if (db.select().from(schema.retirementProfiles).all().length === 0)
    seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
  db.update(schema.retirementProfiles).set(pick).run();
  return db.select().from(schema.retirementProfiles).get()!.id;
}

/** Settings' switch that centres the Simulation on the growth rate table. */
function centreSimulationOnRateTable(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  db.insert(schema.appSettings)
    .values({ key: "simulation_centre_on_rate_table", value: true })
    .run();
}

/** The active profile on its own Custom glide path, holding the seeded mix. */
function seedCustomGlidePath(db: BetterSQLite3Database<typeof sqliteSchema>) {
  const profileId = setProfileGrowth(db, { glidePath: "custom" });
  db.insert(schema.retirementProfileGlidePaths)
    .values(SEEDED_MIX.map((row) => ({ profileId, ...row })))
    .run();
}

/** Seed a full projection-ready dataset with retirement settings + return rates. */
function seedFullProjectionData(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  const { personId, jobId, perfAcctId, snapId } = seedStandardDataset(db);

  // Retirement settings (required by buildEnginePayload)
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
  seedFirstProfileWithRaise(db, "0", PERSON_VALUES);

  // Return rate table
  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 65, rateOfReturn: "0.05" })
    .run();

  // Contribution account linked to the person
  db.insert(schema.contributionAccounts)
    .values({
      accountType: "401k",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      personId,
      performanceAccountId: perfAcctId,
      parentCategory: "Retirement",
    })
    .run();

  return { personId, jobId, perfAcctId, snapId };
}

type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];
type ProjectionInput = Parameters<Caller["projection"]["computeProjection"]>[0];
const NO_OVERRIDES = { accumulationOverrides: [], decumulationOverrides: [] };

/** Year rows of a deterministic projection; fails if it didn't run. */
async function projectionRows(
  caller: Caller,
  input: Partial<ProjectionInput> = {},
) {
  const response = await caller.projection.computeProjection({
    ...NO_OVERRIDES,
    ...input,
  });
  expect(response.result).not.toBeNull();
  return response.result!.projectionByYear;
}

/** Year-end balances of a deterministic projection. */
async function balances(caller: Caller, input: Partial<ProjectionInput> = {}) {
  return (await projectionRows(caller, input)).map((y) => y.allAccountsBalance);
}

/** The resolved decumulation config the engine used in `year`. */
function decumulationConfig(
  rows: Awaited<ReturnType<typeof projectionRows>>,
  year: number,
) {
  const row = rows.find((r) => r.year === year)!;
  expect(row.phase).toBe("decumulation");
  return row.config as {
    withdrawalRate: number;
    withdrawalRoutingMode: string;
  };
}

// ---------------------------------------------------------------------------
// computeProjection — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeProjection cache", () => {
  let spy: MockInstance<typeof engine.calculateProjection> | null = null;
  const engineRuns = () => (spy = vi.spyOn(engine, "calculateProjection"));
  afterEach(() => {
    spy?.mockRestore();
    spy = null;
  });

  it("a second identical call is served from cache (same result, one cache row)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const input = { accumulationOverrides: [], decumulationOverrides: [] };
      const runs = engineRuns();

      const first = await caller.projection.computeProjection(input);
      const runsAfterFirst = runs.mock.calls.length;
      const second = await caller.projection.computeProjection(input);

      expect(second.result).toEqual(first.result);
      // The hit ran no projection at all.
      expect(runsAfterFirst).toBeGreaterThan(0);
      expect(runs).toHaveBeenCalledTimes(runsAfterFirst);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it("a changed input misses the cache and computes fresh (different hash rows)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      await caller.projection.computeProjection({
        selection: { accumulationBudget: { annualExpenses: 50000 } },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    } finally {
      cleanup();
    }
  });

  it("the metadata query does not read or write the cache", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const response = await caller.projection.getProjectionMetadata({});

      expect(response.result).toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it("the metadata query is computeProjection's response with no result", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const full = await caller.projection.computeProjection({});
      const meta = await caller.projection.getProjectionMetadata({});
      expect(full.result).not.toBeNull();
      expect(meta).toEqual({ ...full, result: null });
    } finally {
      cleanup();
    }
  });

  it("forceRefresh bypasses an existing cache hit and recomputes", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const input = { accumulationOverrides: [], decumulationOverrides: [] };
      const runs = engineRuns();

      await caller.projection.computeProjection(input);
      const before = db.select().from(schema.projectionCache).all();
      expect(before).toHaveLength(1);
      const runsBefore = runs.mock.calls.length;
      expect(runsBefore).toBeGreaterThan(0);

      await caller.projection.computeProjection({
        ...input,
        forceRefresh: true,
      });

      const after = db.select().from(schema.projectionCache).all();
      expect(after).toHaveLength(1);
      // The refresh ran the projection again.
      expect(runs).toHaveBeenCalledTimes(runsBefore * 2);
    } finally {
      cleanup();
    }
  });
});

describe("projection router — computeProjection edge cases (continued)", () => {
  it("no return rate at or below the current age: a typed state, not a throw", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      // Only the age-65 breakpoint is left, past the household's age.
      db.delete(schema.returnRateTable)
        .where(eq(schema.returnRateTable.age, 35))
        .run();
      expect(await caller.projection.computeProjection({})).toEqual({
        result: null,
        notConfigured: "no_return_rate",
      });
      expect(await caller.projection.computeCoastFire({})).toEqual({
        result: null,
        notConfigured: "no_return_rate",
        notes: [],
      });
    } finally {
      cleanup();
    }
  });

  it("no return rate: a metadata read still gets settings and budgets", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      const meta = await caller.projection.getProjectionMetadata({});
      expect(meta).not.toHaveProperty("notConfigured");
      expect(meta).toHaveProperty("settings");
    } finally {
      cleanup();
    }
  });

  it("no return rate: the strategy comparison says to set one", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      expect(await caller.projection.computeStrategyComparison()).toEqual({
        strategies: [],
        activeStrategy: null,
        notConfigured: "no_return_rate",
      });
    } finally {
      cleanup();
    }
  });

  it("client decumulation defaults set the routing mode, not the rate", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const rows = await projectionRows(caller, {
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });

      // The client's routing mode wins over the household setting; the
      // withdrawal rate is always the profile's FI rate (the default 4%).
      const retired = rows.filter((r) => r.phase === "decumulation");
      expect(retired.length).toBeGreaterThan(0);
      for (const r of retired) {
        expect(decumulationConfig(rows, r.year)).toMatchObject({
          withdrawalRate: 0.04,
          withdrawalRoutingMode: "waterfall",
        });
      }
    } finally {
      cleanup();
    }
  });

  it("includes router warnings for zero portfolio", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      // Seed person + retirement settings but no portfolio snapshot
      const personId = db
        .insert(schema.people)
        .values({
          name: "Test Person",
          dateOfBirth: "1990-01-01",
          isPrimaryUser: true,
        })
        .returning({ id: schema.people.id })
        .get().id;

      seedJob(db, personId, {
        employerName: "TestCo",
        startDate: "2020-01-01",
        annualSalary: "120000",
      });

      db.insert(schema.retirementSettings)
        .values({
          personId,
          returnAfterRetirement: "0.05",
          annualInflation: "0.03",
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
      seedFirstProfileWithRaise(db, "0", PERSON_VALUES);

      db.insert(schema.returnRateTable)
        .values({ age: 35, rateOfReturn: "0.07" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });

      // Should have warnings about zero portfolio and no contribution accounts
      expect(response.result).not.toBeNull();
      expect(response.result!.warnings.length).toBeGreaterThan(0);
    } finally {
      cleanup();
    }
  });

  it("an accumulation contribution rate caps savings from its year on", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedActiveContributions(db, "20");

      const base = await projectionRows(caller);
      const capped = await projectionRows(caller, {
        accumulationOverrides: [
          {
            year: 2030,
            contributionRate: 0.15,
            routingMode: "waterfall",
            notes: "Cap savings",
          },
        ],
      });

      // The 401k saves 20% of pay; contributionRate is the retirement-savings
      // ceiling, so 15% from 2030 saves less, and leaves earlier years alone.
      const at = (rows: typeof base, year: number) =>
        rows.find((r) => r.year === year)!.allAccountsBalance;
      expect(at(capped, 2029)).toBe(at(base, 2029));
      expect(at(capped, 2030)).toBeLessThan(at(base, 2030));
    } finally {
      cleanup();
    }
  });

  it("applies decumulation overrides", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const rows = await projectionRows(caller, {
        decumulationOverrides: [
          {
            year: 2060,
            withdrawalRoutingMode: "waterfall",
            notes: "Switch routing",
          },
        ],
      });

      // Sticky-forward from 2060; the year before keeps the household's
      // default (bracket filling).
      const mode = (year: number) =>
        decumulationConfig(rows, year).withdrawalRoutingMode;
      expect(mode(2059)).not.toBe("waterfall");
      expect(mode(2060)).toBe("waterfall");
      expect(mode(2070)).toBe("waterfall");
    } finally {
      cleanup();
    }
  });

  it("exercises budget expense override paths", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const base = await balances(caller);
      setRetirementBudget(db, 40000);
      const response = await caller.projection.computeProjection({
        selection: {
          accumulationBudget: { annualExpenses: 50000 },
        },
        ...NO_OVERRIDES,
      });

      expect(response.result).not.toBeNull();
      expect(
        response.result!.projectionByYear.map((y) => y.allAccountsBalance),
      ).not.toEqual(base);
    } finally {
      cleanup();
    }
  });

  it("uses snapshotId parameter", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { perfAcctId, snapId } = seedFullProjectionData(db);

      // A newer, richer snapshot becomes the default...
      seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfAcctId,
          amount: "200000",
          taxType: "preTax",
        },
      ]);

      const latest = await balances(caller);
      // ...and snapshotId picks the original $100k one instead.
      const older = await balances(caller, { snapshotId: snapId });

      expect(older[0]!).toBeLessThan(latest[0]!);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeSimulation
// ---------------------------------------------------------------------------

describe("projection router — computeSimulation", () => {
  it("returns null result when no retirement data exists", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
      });
      expect(response.result).toBeNull();
    } finally {
      cleanup();
    }
  });

  it("Custom's clamp bounds are saved and the simulation reads them", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      await caller.projection.updateClampBounds({
        preset: "custom",
        returnClampMin: -0.2,
        returnClampMax: 0.4,
      });
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });
      expect(response.simulationInputs).toMatchObject({
        returnClampMin: -0.2,
        returnClampMax: 0.4,
      });
    } finally {
      cleanup();
    }
  });

  it("runs the Simulation on the profile's own Custom glide path", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedCustomGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.result!.successRate).toBeGreaterThanOrEqual(0);
      expect(response.result!.successRate).toBeLessThanOrEqual(1);
      expect(response.simulationInputs!.retirementAge).toBe(65);
      expect(
        response.simulationInputs!.assetClasses.map((a) => a.name),
      ).toEqual(["Stocks", "Bonds"]);
      expect(response.simulationInputs!.preset).toBe("custom");
      expect(response.simulationInputs!.presetLabel).toBe("Custom");
      expect(response.simulationInputs!.taxMode).toBe("simple");
    } finally {
      cleanup();
    }
  });

  it("uncentred, the run's fixed-return line stays on the table and the mix compounds below its mean (SIM baseline, D5)", async () => {
    // The table holds 5% from 65: the run's fixed-return line grows at it, never at the mix.
    // The mix's own compounding (median) rate sits below its arithmetic mean whenever there's
    // volatility (SP-10). Which median is right is v0.11's (answer key K6, decision F2).
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });
      expect(response.simulationInputs!.centred).toBe(false);
      const retired =
        response.result!.deterministicProjection.projectionByYear.filter(
          (y) => y.age >= 65,
        );
      expect(retired.length).toBeGreaterThan(0);
      for (const y of retired)
        expect(y.returnRate, `${y.year}`).toBeCloseTo(0.05, 6);
      const shown = response.simulationInputs!;
      expect(shown.blendedMedianRate).toBeLessThan(shown.blendedReturn);
    } finally {
      cleanup();
    }
  });

  it("the shown return and volatility are what a trial draws at today's age", async () => {
    // At 35 the seeded glide path (30: 80/20, 65: 40/60) holds Stocks
    // 0.8 − 0.4 × 5/35 = 74.286%, Bonds 25.714%. Mean: .74286 × 10% +
    // .25714 × 4% = 8.457%. Volatility (SP-53/55, the trials' covariance):
    // log variances ln(1 + .0324/1.21) = .026425 and ln(1 + .0036/1.0816) =
    // .0033229; the pair's covariance 1.1 × 1.04 × (e^(−.2 × .0093705) − 1)
    // = −.0021420; variance .55184 × .0324 + .066122 × .0036 + 2 × .74286 ×
    // .25714 × −.0021420 = .017299, so 13.153%. Not Σ w·σ at the next
    // waypoint (.4 × 18% + .6 × 6% = 10.8%). Both are above inflation; the screen adds the plan's
    // 3%: 1.08457 × 1.03 − 1 = 11.711%, and 1.03 × 13.153% = 13.548%.
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });
      const shown = response.simulationInputs!;
      expect(shown.currentAge).toBe(35);
      expect(shown.currentAllocation[1]).toBeCloseTo(0.742857, 5);
      expect(shown.blendedReturn).toBeCloseTo(1.084571 * 1.03 - 1, 5);
      expect(shown.blendedVol).toBeCloseTo(0.13153 * 1.03, 4);
    } finally {
      cleanup();
    }
  });

  it("with Settings' switch on, a typical run compounds at the table; off, at the mix", async () => {
    // The table holds 7% at 35 and 5% from 65. Centred, the shown return is the glide path's
    // mix moved so that its compounding rate is the table's 7% at 35. The line runs on the
    // table either way.
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const run = { numTrials: 100, taxMode: "simple", seed: 42 } as const;
      setProfileGrowth(db, { glidePath: "default" });
      const uncentred = await caller.projection.computeSimulation(run);
      centreSimulationOnRateTable(db);
      const response = await caller.projection.computeSimulation(run);
      const shown = response.simulationInputs!;
      expect(shown.centred).toBe(true);
      expect(shown.blendedMedianRate).toBeCloseTo(0.07, 6);
      for (const result of [response.result!, uncentred.result!]) {
        const retired = result.deterministicProjection.projectionByYear.filter(
          (y) => y.age >= 65,
        );
        for (const y of retired) expect(y.returnRate).toBeCloseTo(0.05, 6);
      }
      expect(uncentred.simulationInputs!.centred).toBe(false);
      expect(uncentred.simulationInputs!.blendedReturn).not.toBeCloseTo(
        shown.blendedReturn,
        3,
      );
    } finally {
      cleanup();
    }
  });

  it("runs MC with advanced tax mode", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "advanced",
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.taxMode).toBe("advanced");
    } finally {
      cleanup();
    }
  });

  it("Simple tax mode counts retirement money only: a Portfolio brokerage changes nothing", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { personId, snapId } = seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const run = (taxMode: "simple" | "advanced") =>
        caller.projection.computeSimulation({
          numTrials: 100,
          taxMode,
          seed: 42,
          forceRefresh: true,
        });
      const before = await run("simple");

      // $1M Portfolio brokerage, saving into it every year.
      const [perf] = db
        .insert(schema.performanceAccounts)
        .values({
          institution: "Vanguard",
          accountType: "brokerage",
          accountLabel: "Vanguard Brokerage",
          ownershipType: "individual",
          ownerPersonId: personId,
          parentCategory: "Portfolio",
        })
        .returning()
        .all();
      db.insert(schema.portfolioAccounts)
        .values({
          snapshotId: snapId,
          performanceAccountId: perf!.id,
          amount: "1000000",
          taxType: "afterTax",
          institution: "Vanguard",
          accountType: "brokerage",
          ownerPersonId: personId,
          parentCategory: "Portfolio",
        })
        .run();
      db.insert(schema.contributionAccounts)
        .values({
          accountType: "brokerage",
          taxTreatment: "after_tax",
          employerMatchType: "none",
          isActive: true,
          personId,
          performanceAccountId: perf!.id,
          parentCategory: "Portfolio",
        })
        .run();

      const after = await run("simple");
      expect(after.simulationInputs!.startingBalance).toBe(
        before.simulationInputs!.startingBalance,
      );
      expect(after.simulationInputs!.annualContributions).toBeCloseTo(
        before.simulationInputs!.annualContributions,
        2,
      );
      expect(after.result!.successRate).toBe(before.result!.successRate);
      expect(after.result!.percentileBands).toEqual(
        before.result!.percentileBands,
      );
      // The assumptions panel shows retirement money in Advanced too.
      expect((await run("advanced")).simulationInputs!.startingBalance).toBe(
        before.simulationInputs!.startingBalance,
      );
    } finally {
      cleanup();
    }
  });

  it("runs the system glide path a profile is on, by its stored name", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      setProfileGrowth(db, { glidePath: "default" });

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });
      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.preset).toBe("default");
      expect(response.simulationInputs!.presetLabel).toBe("Balanced");
    } finally {
      cleanup();
    }
  });

  it("applies UI asset class overrides to MC", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 1, meanReturn: 0.12, stdDev: 0.2 }],
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.hasAssetClassOverrides).toBe(true);
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.12);
      expect(stockClass?.stdDev).toBeCloseTo(0.2);
    } finally {
      cleanup();
    }
  });

  it("rejects invalid asset class override IDs", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedGlidePath(db);

      await expect(
        caller.projection.computeSimulation({
          numTrials: 100,
          assetClassOverrides: [{ id: 9999, meanReturn: 0.12 }],
        }),
      ).rejects.toThrow(/no longer active/);
    } finally {
      cleanup();
    }
  });

  it("uses saved overrides from appSettings", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Save asset class overrides to appSettings
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // Save inflation overrides
      db.insert(schema.appSettings)
        .values({
          key: "mc_inflation_overrides",
          value: { stdDev: 0.015 } as unknown as string,
        })
        .run();

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.savedOverrides.assetClassOverrides).toHaveLength(1);
      // Saved overrides are applied to the run, not just echoed back.
      const stocks = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stocks?.meanReturn).toBeCloseTo(0.11);
      expect(response.simulationInputs!.inflationRisk.stdDev).toBeCloseTo(
        0.015,
      );
    } finally {
      cleanup();
    }
  });

  it("explicit inflationRisk overrides saved inflation overrides", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved inflation override in DB
      db.insert(schema.appSettings)
        .values({
          key: "mc_inflation_overrides",
          value: { stdDev: 0.02 } as unknown as string,
        })
        .run();

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        inflationRisk: { stdDev: 0.008 },
      });

      expect(response.result).not.toBeNull();
      // The explicit inflationRisk should take priority
      expect(response.simulationInputs!.inflationRisk.stdDev).toBeCloseTo(
        0.008,
      );
    } finally {
      cleanup();
    }
  });

  it("MC with expense overrides (accumulation + decumulation)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      setRetirementBudget(db, 40000);

      const response = await caller.projection.computeSimulation({
        selection: {
          accumulationBudget: { annualExpenses: 50000 },
        },
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.accumulationExpenseOverride).toBe(
        50000,
      );
      expect(response.simulationInputs!.decumulationExpenseOverride).toBe(
        40000,
      );
    } finally {
      cleanup();
    }
  });

  it("MC with accumulation and decumulation overrides", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const run = (extra: object) =>
        caller.projection.computeSimulation({
          numTrials: 100,
          seed: 42,
          ...extra,
        });
      const base = await run({});
      const response = await run({
        accumulationOverrides: [
          { year: 2030, contributionRate: 0.2, notes: "Boost savings" },
        ],
        decumulationOverrides: [
          { year: 2060, withdrawalRoutingMode: "waterfall" },
        ],
      });

      expect(response.result).not.toBeNull();
      // Same seed, different plan → the simulated bands move.
      expect(response.result!.percentileBands).not.toEqual(
        base.result!.percentileBands,
      );
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// The readings' peek of a cached run (read through getNestEgg)
// ---------------------------------------------------------------------------

describe("projection router — a reading's Simulation peek", () => {
  it("reads the cached run and its run time, never running trials", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = {
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      } as const;
      const runsBefore = mcRuns.count;
      const empty = await caller.projection.readings.getNestEgg(input);
      expect(empty.run).toEqual({ status: "notRun" });
      expect(mcRuns.count).toBe(runsBefore);

      await caller.projection.computeSimulation(input);
      // What the full query's peek returns (the cache keeps whole seconds).
      const full = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
      });
      assert(full.result && "simulationInputs" in full);
      const peek = await caller.projection.readings.getNestEgg(input);
      expect(mcRuns.count).toBe(runsBefore + 1);
      // The run names the glide path it ran on: Moderate, with no profile.
      expect(peek.run).toEqual({
        status: "ran",
        ranAt: full.simulationInputs.computedAt,
        preset: "default",
      });
    } finally {
      cleanup();
    }
  });

  it("reads the run on the profile's glide path, whatever preset is stored; a page can't send one", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      db.insert(schema.appSettings)
        .values({
          key: "simulation_preset",
          value: "custom" as unknown as string,
        })
        .run();
      const input = { numTrials: 100, taxMode: "simple", seed: 42 } as const;
      await caller.projection.computeSimulation(input);
      const peek = await caller.projection.readings.getNestEgg(input);
      expect(peek.run).toMatchObject({ status: "ran", preset: "default" });
      await expect(
        caller.projection.computeSimulation({
          ...input,
          ...({ preset: "custom" } as object),
        }),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });

  it("peeks at Default when the saved preset is one this version doesn't know", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      db.insert(schema.appSettings)
        .values({
          key: "simulation_preset",
          value: "newer-preset" as unknown as string,
        })
        .run();
      const peek = await caller.projection.readings.getNestEgg({
        numTrials: 100,
      });
      expect(peek.run.status).not.toBe("ran");
    } finally {
      cleanup();
    }
  });

  it("rejects what the full query's input rejects", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      await expect(
        caller.projection.readings.getNestEgg({ numTrials: 5 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeSimulation — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeSimulation cache", () => {
  fewTrialsForCacheTests();

  it("a second identical unseeded call reuses the same minted seed and result", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const first = await caller.projection.computeSimulation(input);
      const second = await caller.projection.computeSimulation(input);

      expect(second.simulationInputs!.seed).toBe(first.simulationInputs!.seed);
      expect(second.result).toEqual(first.result);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it("an explicit seed is honored on a miss and reproducible on a hit", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100, seed: 777 };

      const first = await caller.projection.computeSimulation(input);
      const second = await caller.projection.computeSimulation(input);

      expect(first.simulationInputs!.seed).toBe(777);
      expect(second.simulationInputs!.seed).toBe(777);
      expect(second.result).toEqual(first.result);
    } finally {
      cleanup();
    }
  });

  it("forceRefresh mints a new seed and writes a fresh row", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const first = await caller.projection.computeSimulation(input);
      const refreshed = await caller.projection.computeSimulation({
        ...input,
        forceRefresh: true,
      });

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
      expect(refreshed.simulationInputs!.seed).not.toBe(
        first.simulationInputs!.seed,
      );
    } finally {
      cleanup();
    }
  });

  it("peekOnly returns a null result and never writes a cache row on a miss", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        peekOnly: true,
      });

      expect(response.result).toBeNull();
      expect(response.simulationInputs!.seed).toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it("peekOnly returns the cached result without recomputing on a hit", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const real = await caller.projection.computeSimulation(input);
      const peeked = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.simulationInputs!.seed).toBe(real.simulationInputs!.seed);
      expect(peeked.simulationInputs!.computedAt).not.toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  /**
   * Regression test: forceRefresh + peekOnly together used to silently
   * discard the real cached result. forceRefresh forced the cache read to
   * null unconditionally, so a peekOnly request that ALSO happened to set
   * forceRefresh fell into the "no cache, peekOnly" branch and returned an
   * empty peek — even though a real cached run existed and peekOnly's own
   * contract is "report what's cached, never compute." peekOnly must win:
   * it always reads the real cache, regardless of forceRefresh.
   */
  it("the dashboard's peek finds the Retirement page's default run, with and without saved Changes by year", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // Both build from usePlanEngineInput; the page adds the default
      // simulation's settings, the dashboard sends none of them.
      const plan = {
        decumulationDefaults: {
          withdrawalTaxPreference:
            defaultDecumulationConfig().withdrawalTaxPreference,
        },
      };
      const page = {
        ...plan,
        numTrials: DEFAULT_SIMULATION.numTrials,
        taxMode: DEFAULT_SIMULATION.taxMode,
      };
      const dashboardPeek = () =>
        caller.projection.computeSimulation({
          ...plan,
          peekOnly: true,
        });

      const run = await caller.projection.computeSimulation(page);
      expect((await dashboardPeek()).result).toEqual(run.result);

      // Saved Changes by year: the page leaves them out until edited (the
      // server applies the saved rows) — the peek still hits, and it
      // reflects them.
      const year = new Date().getFullYear() + 2;
      await caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        overrides: [{ year, contributionRate: 0 }],
      });
      const withSaved = await caller.projection.computeSimulation(page);
      expect(withSaved.result).not.toEqual(run.result);
      expect((await dashboardPeek()).result).toEqual(withSaved.result);
    } finally {
      cleanup();
    }
  });

  it("peekOnly still returns the cached result even when forceRefresh is also set", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const real = await caller.projection.computeSimulation(input);
      const peeked = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
        forceRefresh: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.simulationInputs!.seed).toBe(real.simulationInputs!.seed);
      // Still exactly one row — peekOnly+forceRefresh together must not
      // trigger a fresh computation/write.
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    } finally {
      cleanup();
    }
  });
});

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
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeStrategyComparison();
      expect(response.strategies).toEqual([]);
      expect(response.activeStrategy).toBeNull();
    } finally {
      cleanup();
    }
  });

  it("returns strategy comparison with seeded data (no MC data)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("returns strategy comparison with MC success rates when asset data exists", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("strategy comparison with expense overrides", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("strategy comparison with snapshot override", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("a newly saved Changes by year row reaches the comparison (no stale cache hit)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeStrategyComparison — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeStrategyComparison cache", () => {
  cannedSimulation();

  it("a second identical call is served from cache (same result, one cache row)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("a changed input misses the cache and computes fresh (different hash rows)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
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
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  // Regression test for a real bug: the cache
  // key used to hash `activeStrategy, userStrategyParams` instead of the
  // full resolved `decumulationDefaults`, so it omitted
  // `settings.withdrawalRoutingMode` (and distributionTaxRates) entirely —
  // changing a household's Withdrawal Routing setting silently served a
  // stale comparison computed under the OLD mode until the cache expired.
  it("changing withdrawalRoutingMode invalidates the cache", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  // Same class of bug, different field: rmdExcessHandling/qcdMaximize/
  // rmdSmoothingEnabled/discretionaryWithdrawalOrder were silently dropped
  // to engine defaults (not read from settings at all, not just excluded
  // from the cache key) — this proves both halves of the fix: the fields
  // are now READ (buildDecumulationDefaults) and the cache key now
  // reflects a change to one of them.
  it("changing discretionaryWithdrawalOrder invalidates the cache", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  // Persisted `withdrawal_order` — now read via buildDecumulationDefaults
  // (no client override sent by this procedure) and folded into the hashed
  // `decumulationDefaults`, so a change to the household's saved order must
  // invalidate the comparison cache the same way.
  it("changing the persisted withdrawalOrder invalidates the cache", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeProjection — additional edge cases for coverage
// ---------------------------------------------------------------------------

describe("projection router — computeProjection edge cases", () => {
  it("handles multiple people in the household", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      // Person 1 (primary)
      const person1Id = db
        .insert(schema.people)
        .values({
          name: "Person 1",
          dateOfBirth: "1990-01-01",
          isPrimaryUser: true,
        })
        .returning({ id: schema.people.id })
        .get().id;

      // Person 2
      const person2Id = db
        .insert(schema.people)
        .values({ name: "Person 2", dateOfBirth: "1992-06-15" })
        .returning({ id: schema.people.id })
        .get().id;

      // Jobs for both
      seedJob(db, person1Id, {
        employerName: "Company A",
        startDate: "2020-01-01",
        annualSalary: "100000",
      });
      seedJob(db, person2Id, {
        employerName: "Company B",
        startDate: "2020-01-01",
        annualSalary: "80000",
      });

      // Budget profile
      db.insert(schema.budgetProfiles)
        .values({
          name: "Main Budget",
          isActive: true,
          columnLabels: ["Standard"],
        })
        .run();

      // Retirement settings for person 1
      db.insert(schema.retirementSettings)
        .values({
          personId: person1Id,
          returnAfterRetirement: "0.05",
          annualInflation: "0.03",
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
      seedFirstProfileWithRaise(db, "0", PERSON_VALUES);

      db.insert(schema.returnRateTable)
        .values({ age: 35, rateOfReturn: "0.07" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      expect(response).toHaveProperty("people");
      expect(response.people!.length).toBeGreaterThanOrEqual(1);
    } finally {
      cleanup();
    }
  });

  it("handles roth contribution account", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { personId } = seedFullProjectionData(db);

      // Add a Roth contribution account
      const rothPerfAcctId = seedPerformanceAccount(db, {
        accountLabel: "Roth 401k",
        institution: "Vanguard",
        accountType: "401k",
        parentCategory: "Retirement",
      });

      seedSnapshot(db, "2025-02-01", [
        {
          performanceAccountId: rothPerfAcctId,
          amount: "50000",
          taxType: "taxFree",
          institution: "Vanguard",
          accountType: "401k",
        },
      ]);

      const rothContribAcct = db
        .insert(schema.contributionAccounts)
        .values({
          accountType: "401k",
          taxTreatment: "tax_free",
          employerMatchType: "none",
          isActive: true,
          personId,
          performanceAccountId: rothPerfAcctId,
          parentCategory: "Retirement",
        })
        .returning({ id: schema.contributionAccounts.id })
        .get();

      const profileId = seedContributionProfile(db, {
        name: "Roth Test Profile",
        contributionActiveFields: {
          contributionAccounts: {
            [String(rothContribAcct.id)]: {
              contributionValue: "0.05",
              contributionMethod: "percent_of_salary",
            },
          },
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      expect(response.result).not.toBeNull();
      expect(response.contributionSpecs!.length).toBeGreaterThanOrEqual(1);
    } finally {
      cleanup();
    }
  });

  it("names an HSA spec's stored coverage in its tax type", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { personId } = seedFullProjectionData(db);
      const hsaPerformanceAccountId = seedPerformanceAccount(db, {
        accountLabel: "HSA",
        institution: "Example HSA Bank",
        accountType: "hsa",
        parentCategory: "Retirement",
      });
      const hsaAccount = db
        .insert(schema.contributionAccounts)
        .values({
          accountType: "hsa",
          taxTreatment: "hsa",
          employerMatchType: "none",
          hsaCoverageType: "family",
          isActive: true,
          personId,
          performanceAccountId: hsaPerformanceAccountId,
          parentCategory: "Retirement",
        })
        .returning({ id: schema.contributionAccounts.id })
        .get();
      const profileId = seedContributionProfile(db, {
        name: "HSA Profile",
        contributionActiveFields: {
          contributionAccounts: {
            [String(hsaAccount.id)]: {
              contributionValue: "100",
              contributionMethod: "fixed_monthly",
            },
          },
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const hsa = response.contributionSpecs!.find((s) => s.category === "hsa");
      expect(hsa?.taxTypeText).toBe("HSA · Family");
      const others = response.contributionSpecs!.filter(
        (s) => s.category !== "hsa",
      );
      expect(others.every((s) => !s.taxTypeText.includes("·"))).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("adds the Family limit to an HSA row the cap sizes at Family though it isn't", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { personId } = seedFullProjectionData(db);
      const hsaPerformanceAccountId = seedPerformanceAccount(db, {
        accountLabel: "HSA",
        institution: "Example HSA Bank",
        accountType: "hsa",
        parentCategory: "Retirement",
      });
      // One person, married filing jointly: a Self Only row, a Family row, one with no coverage.
      const ids = (["self_only", "family", null] as const).map(
        (hsaCoverageType) =>
          db
            .insert(schema.contributionAccounts)
            .values({
              accountType: "hsa",
              taxTreatment: "hsa",
              employerMatchType: "none",
              hsaCoverageType,
              isActive: true,
              personId,
              performanceAccountId: hsaPerformanceAccountId,
              parentCategory: "Retirement",
            })
            .returning({ id: schema.contributionAccounts.id })
            .get().id,
      );
      const profileId = seedContributionProfile(db, {
        name: "HSA Profile",
        contributionActiveFields: {
          contributionAccounts: Object.fromEntries(
            ids.map((id) => [
              String(id),
              { contributionValue: "50", contributionMethod: "fixed_monthly" },
            ]),
          ),
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const texts = response
        .contributionSpecs!.filter((s) => s.category === "hsa")
        .map((s) => s.taxTypeText)
        .sort();
      expect(texts).toEqual([
        "HSA (Family limit)",
        "HSA · Family",
        "HSA · Self Only (Family limit)",
      ]);
    } finally {
      cleanup();
    }
  });

  it("exercises the returnRateSummary computation", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      // Add more return rate entries for richer coverage
      db.insert(schema.returnRateTable)
        .values({ age: 40, rateOfReturn: "0.065" })
        .run();
      db.insert(schema.returnRateTable)
        .values({ age: 50, rateOfReturn: "0.06" })
        .run();
      db.insert(schema.returnRateTable)
        .values({ age: 70, rateOfReturn: "0.04" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const summary = response.returnRateSummary;
      expect(summary!.retirementRate).toBeCloseTo(0.05);
      // The glide from 7% (35) to 5% (65) averages in between.
      expect(summary!.avgAccumulation).toBeLessThan(0.07);
      expect(summary!.avgAccumulation).toBeGreaterThan(0.05);
      expect(summary!.schedule.length).toBeGreaterThan(0);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeSimulation — edge cases
// ---------------------------------------------------------------------------

describe("projection router — MC edge cases", () => {
  it("every shipped preset can run", async () => {
    const { rawDb, cleanup } = await createTestCaller(adminSession);
    try {
      const { loadGrowthModel } =
        await import("@/server/services/simulation/growth-model");
      for (const key of ["aggressive", "default", "conservative"] as const)
        expect(
          (await loadGrowthModel(rawDb, null, 65, undefined, key))
            .notConfigured,
          key,
        ).toBeNull();
    } finally {
      cleanup();
    }
  });

  it("a profile on a system glide path the database lacks never runs another mix under its name", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      seedCustomGlidePath(db);
      setProfileGrowth(db, { glidePath: "aggressive" });
      const mc = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });
      expect(mc).toMatchObject({ result: null, notConfigured: "no_presets" });
      const comparison = await caller.projection.computeStrategyComparison();
      expect(comparison).toMatchObject({ notConfigured: "no_presets" });
      const analysis = await caller.projection.computeStrategyAnalysis();
      expect(analysis).toMatchObject({
        baseline: null,
        notConfigured: "no_presets",
      });
    } finally {
      cleanup();
    }
  });

  it("MC with no glide path (empty custom glide path) says so instead of running", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      // The profile is on Custom with no rows of its own.
      setProfileGrowth(db, { glidePath: "custom" });

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).toBeNull();
      expect(response).toMatchObject({ notConfigured: "no_glide_path" });
    } finally {
      cleanup();
    }
  });

  it("MC with custom decumulation defaults", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        decumulationDefaults: {
          withdrawalRoutingMode: "waterfall",
        },
      });

      expect(response.result).not.toBeNull();
    } finally {
      cleanup();
    }
  });

  it("MC with snapshotId", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { perfAcctId, snapId } = seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // A newer $250k snapshot is the default; snapshotId picks the $100k one.
      seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfAcctId,
          amount: "250000",
          taxType: "preTax",
        },
      ]);

      const run = (extra: object) =>
        caller.projection.computeSimulation({
          numTrials: 100,
          seed: 42,
          ...extra,
        });
      const latest = await run({});
      const older = await run({ snapshotId: snapId });

      expect(older.result).not.toBeNull();
      expect(older.result!.percentileBands).not.toEqual(
        latest.result!.percentileBands,
      );
    } finally {
      cleanup();
    }
  });

  it("UI asset class overrides merge with saved DB overrides", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved override for asset class 1
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // UI override for asset class 2 (should merge, not replace)
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 2, meanReturn: 0.06 }],
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.hasAssetClassOverrides).toBe(true);
      // Both overrides should be active
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      const bondClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 2,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.11);
      expect(bondClass?.meanReturn).toBeCloseTo(0.06);
    } finally {
      cleanup();
    }
  });

  it("UI asset class override replaces same-id saved override", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved override for asset class 1
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // UI override for the SAME asset class 1 (should replace)
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 1, meanReturn: 0.15 }],
      });

      expect(response.result).not.toBeNull();
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.15);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeStrategyAnalysis
// ---------------------------------------------------------------------------

describe("projection router — computeStrategyAnalysis", () => {
  it("returns empty recommendations when no retirement data exists", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeStrategyAnalysis();
      expect(response.baseline).toBeNull();
      expect(response.recommendations).toEqual([]);
      expect(response.strategyLabel).toBe("");
    } finally {
      cleanup();
    }
  });

  it("returns empty when no MC data (no asset classes/glide path)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      // No asset classes or glide path
      clearSimulationPresets(db);
      const response = await caller.projection.computeStrategyAnalysis();
      expect(response.baseline).toBeNull();
      expect(response.recommendations).toEqual([]);
    } finally {
      cleanup();
    }
  });

  it("runs analysis with MC data and returns recommendations", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("runs analysis for a dynamic strategy with lever params", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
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
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("retire later on a published mix: the draws and VPW's stock share take the later plan's mix", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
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
    } finally {
      cleanup();
    }
  });

  it("retire later on a typed table: the same rates", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const { base, later } = await retireLaterRuns(caller, db, {
        emptyTable: false,
      });
      expect(later.returnRates).toEqual(base.returnRates);
      expect(later.stockShareByAge).toEqual(base.stockShareByAge);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeStressTest
// ---------------------------------------------------------------------------

describe("projection router — computeStressTest", () => {
  it("returns empty scenarios when no retirement data is seeded", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeStressTest();
      expect(response).toEqual({
        plan: null,
        scenarios: [],
        retirementAge: null,
      });
    } finally {
      cleanup();
    }
  });

  it("no return rate: says so, with no rows", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      expect(await caller.projection.computeStressTest()).toEqual({
        plan: null,
        scenarios: [],
        retirementAge: null,
        notConfigured: "no_return_rate",
      });
    } finally {
      cleanup();
    }
  });

  /** The stress test's plan row, its stress rows and the nest egg reading, on the page's input. */
  async function planBesideReading(caller: Caller) {
    const page = { selection: {} };
    const stress = await caller.projection.computeStressTest(page);
    const reading = await caller.projection.readings.getNestEgg(page);
    const [weak, strong] = stress.scenarios;
    return { stress, weak, strong, atRetirement: reading.atRetirement };
  }

  it("a single person: the plan row is the nest egg reading's, at their retirement age", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const { stress, weak, strong, atRetirement } =
        await planBesideReading(caller);
      expect(stress.retirementAge).toBe(65);
      expect(atRetirement?.age).toBe(65);
      expect(stress.plan?.nestEggToday).toBe(
        Math.round(atRetirement!.baseline!.today * 100) / 100,
      );
      expect(weak!.nestEggToday).toBeLessThan(stress.plan!.nestEggToday!);
      expect(strong!.nestEggToday).toBeGreaterThan(stress.plan!.nestEggToday!);
    } finally {
      cleanup();
    }
  });

  it("a couple whose partner retires later: the plan row sits between Weak and Strong, at the reading's age", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const partner = db
        .insert(schema.people)
        .values({ name: "Partner", dateOfBirth: "1990-06-15" })
        .returning({ id: schema.people.id })
        .get().id;
      seedJob(db, partner);
      // seedFullProjectionData made the first profile; both people raise 3% a year.
      const profileId = db.select().from(schema.retirementProfiles).get()!.id;
      db.update(schema.retirementProfilePeople)
        .set({ salaryAnnualIncrease: "0.03" })
        .run();
      db.insert(schema.retirementProfilePeople)
        .values({
          profileId,
          personId: partner,
          retirementAge: 70,
          endAge: 90,
          salaryAnnualIncrease: "0.03",
        })
        .run();
      const { stress, weak, strong, atRetirement } =
        await planBesideReading(caller);
      // Withdrawals start when the partner retires: the plan's age then is 70, not the
      // primary person's own 65, for the reading and every row alike.
      expect(stress.retirementAge).toBe(70);
      expect(atRetirement?.age).toBe(70);
      expect(stress.plan?.nestEggToday).toBe(
        Math.round(atRetirement!.baseline!.today * 100) / 100,
      );
      expect(weak!.nestEggToday).toBeLessThan(stress.plan!.nestEggToday!);
      expect(strong!.nestEggToday).toBeGreaterThan(stress.plan!.nestEggToday!);
    } finally {
      cleanup();
    }
  });

  it("returns the two stress rows with seeded data", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const response = await caller.projection.computeStressTest();
      expect(Array.isArray(response.scenarios)).toBe(true);
      expect(response.scenarios.map((s) => s.key)).toEqual(["weak", "strong"]);
      expect(response.retirementAge).toBeGreaterThan(0);

      for (const scenario of response.scenarios) {
        expect(scenario).toHaveProperty("label");
        expect(scenario).toHaveProperty("firstYearRate");
      }
    } finally {
      cleanup();
    }
  });

  it("accepts optional overrides without throwing", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      setRetirementBudget(db, 4000);

      const response = await caller.projection.computeStressTest({
        selection: {
          accumulationBudget: { annualExpenses: 5000 },
        },
      });
      expect(Array.isArray(response.scenarios)).toBe(true);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeCoastFire
// ---------------------------------------------------------------------------

describe("projection router — computeCoastFire", () => {
  it("returns null result when no retirement data is seeded", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeCoastFire({});
      expect(response).toEqual({ result: null, notes: [] });
    } finally {
      cleanup();
    }
  });

  it("returns coast FIRE result object with seeded data", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);

      const response = await caller.projection.computeCoastFire({});
      const r = response.result!;
      expect(r).not.toBeNull();
      // Earliest age contributions can stop: between today (35, the
      // engine's current age) and the retirement age (65) for this fixture.
      expect(r.coastFireAge).toBeGreaterThanOrEqual(35);
      expect(r.coastFireAge).toBeLessThan(65);
      expect(r.projectedExpensesAtRetirementToday).toBeGreaterThan(0);
    } finally {
      cleanup();
    }
  });

  it("notes an unreadable saved snapshot pick in the reading, input sent or not", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const note =
        "The saved Portfolio Snapshot can't be read, so the latest snapshot is used.";
      const unnoted = await caller.projection.readings.getCoastFire();
      expect(unnoted.notes).not.toContain(note);

      seedAppSetting(db, "retirement_snapshot_id", "not an id");
      // No input is the chat's call; an input with no snapshot is the pages'.
      for (const input of [undefined, {}]) {
        const reading = await caller.projection.readings.getCoastFire(input);
        expect(reading.notes).toContain(note);
      }
    } finally {
      cleanup();
    }
  });

  it("notes an unreadable saved snapshot pick in the plan verdict reading too", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      const note =
        "The saved Portfolio Snapshot can't be read, so the latest snapshot is used.";
      expect((await caller.projection.readings.getPlanVerdict()).notes).toEqual(
        [],
      );

      seedAppSetting(db, "retirement_snapshot_id", "not an id");
      for (const input of [undefined, {}]) {
        const reading = await caller.projection.readings.getPlanVerdict(input);
        expect(reading.notes).toContain(note);
      }
    } finally {
      cleanup();
    }
  });

  it("accepts a client decumulation routing override", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);

      const response = await caller.projection.computeCoastFire({
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });
      expect(response.result).not.toBeNull();
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireSimulation
// ---------------------------------------------------------------------------
// computeCoastFireSimulation fetches `mc_preset_glide_paths` via raw SQL
// (coast-fire.ts). This call site was missed by the original F5 fix
// (commit 53c9fa5) because it uses a generic type parameter —
// `ctx.db.execute<{...}>(...)` — which the grep used to find F5's other
// call sites (`\.execute\(`) doesn't match (the `(` comes after the `<...>`
// closes). Found via this test file during T14 work and fixed in a
// follow-up commit by switching to compat.ts's queryRaw(), same as F5.

describe("projection router — computeCoastFireSimulation", () => {
  it("says there are no simulation presets instead of unreachable", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toEqual({
        result: null,
        computedAt: null,
        notConfigured: "no_presets",
      });
    } finally {
      cleanup();
    }
  });

  it("refuses a glide path whose active classes don't add up to 100%", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // Bonds (class 2) holds part of every age's mix.
      db.update(schema.assetClassParams)
        .set({ isActive: false })
        .where(eq(schema.assetClassParams.id, 2))
        .run();
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "glide_path_mismatch" });
    } finally {
      cleanup();
    }
  });

  it("refuses stored correlations that contradict each other", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // A correlation above 1: no two returns can have it.
      db.update(schema.assetClassCorrelations)
        .set({ correlation: "1.5" })
        .run();
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "correlations_not_psd" });
    } finally {
      cleanup();
    }
  });

  it("the probe says why too", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response).toMatchObject({
        result: null,
        notConfigured: "no_presets",
      });
    } finally {
      cleanup();
    }
  });

  it("says there are no asset classes when the Default preset has none", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      seedDefaultMcPreset(db);
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "no_asset_classes" });
    } finally {
      cleanup();
    }
  });

  it("returns a null result when no data is seeded", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toEqual({ result: null, computedAt: null });
    } finally {
      cleanup();
    }
  });

  it("returns a result with seeded data on Moderate", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response.result).not.toBeNull();
      expect(typeof response.result?.successRate).toBe("number");
      expect(response.result?.retired).toBe(false);

      // Past the plan's retirement age the result says the household is retired.
      db.update(schema.retirementProfilePeople)
        .set({ retirementAge: 25 })
        .run();
      const retired = await caller.projection.computeCoastFireSimulation({
        forceRefresh: true,
      });
      expect(retired.result?.retired).toBe(true);
      expect(retired.result?.probesRun).toBe(1);
    } finally {
      cleanup();
    }
  });

  it("accepts decumulationDefaults override input without a schema-validation error", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireSimulation({
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });
      expect(response.result).not.toBeNull();
      expect(typeof response.result?.successRate).toBe("number");
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireProbe (Coast FIRE "Custom Age" picker)
// ---------------------------------------------------------------------------

describe("projection router — computeCoastFireProbe", () => {
  it("returns a null result when no data is seeded", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response).toEqual({ result: null, computedAt: null });
    } finally {
      cleanup();
    }
  });

  it("returns a CoastFireProbeResult (not a CoastFireSimulationResult) for an in-range age", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response.result).not.toBeNull();
      expect(response.result?.probeAge).toBe(40);
      expect(typeof response.result?.successRate).toBe("number");
      expect(typeof response.result?.passes).toBe("boolean");
      // Deliberately NOT a CoastFireSimulationResult shape -- see coast-fire-probe.ts's
      // docblock (status: "found" can't represent a failing probe).
      expect(response.result).not.toHaveProperty("status");
      expect(response.result).not.toHaveProperty("coastFireAge");
      expect(response.result).not.toHaveProperty("warning");
      expect(response.result).not.toHaveProperty("stopNowSuccessRate");
    } finally {
      cleanup();
    }
  });

  it("rejects an out-of-range probeAge (>= retirementAge) with BAD_REQUEST", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db); // retirementAge: 65
      seedAssetClasses(db);
      seedCorrelations(db);
      seedDefaultMcPreset(db);

      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 65 }),
      ).rejects.toThrow();
      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 200 }),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });

  it("rejects an unauthenticated caller", async () => {
    const { caller, cleanup } = await createTestCaller({
      user: null as never,
      expires: "",
    } as never);
    try {
      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 40 }),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireSimulation — persistent projection cache
// ---------------------------------------------------------------------------

/** Moderate's row (the `default` key), once. */
function seedDefaultMcPreset(db: BetterSQLite3Database<typeof sqliteSchema>) {
  db.insert(schema.simulationPresets)
    .values({
      key: "default",
      label: "Moderate",
      sortOrder: 0,
      isActive: true,
    })
    .onConflictDoNothing()
    .run();
}

describe("projection router — computeCoastFireSimulation cache", () => {
  cannedSimulation();

  // A search keeps its answer and each age it ran whole; a second call adds no row.
  it("a second identical call is served from cache (same result, no new cache row)", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const first = await caller.projection.computeCoastFireSimulation({});
      const runsAfterFirst = mcRuns.count;
      const rowsAfterFirst = db.select().from(schema.projectionCache).all();
      const second = await caller.projection.computeCoastFireSimulation({});

      expect(second.result).toEqual(first.result);
      expect(runsAfterFirst).toBeGreaterThan(0);
      expect(mcRuns.count).toBe(runsAfterFirst);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(rowsAfterFirst.length);
    } finally {
      cleanup();
    }
  });

  it("forceRefresh bypasses an existing cache hit and re-searches", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const runsAtStart = mcRuns.count;
      await caller.projection.computeCoastFireSimulation({});
      const before = db.select().from(schema.projectionCache).all();
      expect(before.length).toBeGreaterThan(0);
      const runsBefore = mcRuns.count;
      expect(runsBefore).toBeGreaterThan(runsAtStart);

      await caller.projection.computeCoastFireSimulation({
        forceRefresh: true,
      });

      const after = db.select().from(schema.projectionCache).all();
      expect(after.map((row) => row.inputHash).sort()).toEqual(
        before.map((row) => row.inputHash).sort(),
      );
      // The refresh ran the whole search again, age by age.
      expect(mcRuns.count - runsBefore).toBe(runsBefore - runsAtStart);
    } finally {
      cleanup();
    }
  });

  it("peekOnly returns a null result and never runs the search on a miss", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const runsBefore = mcRuns.count;
      const response = await caller.projection.computeCoastFireSimulation({
        peekOnly: true,
      });

      expect(response.result).toBeNull();
      expect(response.computedAt).toBeNull();
      expect(mcRuns.count).toBe(runsBefore);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it("peekOnly returns the cached result without re-searching on a hit", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const real = await caller.projection.computeCoastFireSimulation({});
      const runsAfterReal = mcRuns.count;
      const rowsAfterReal = db.select().from(schema.projectionCache).all();
      const peeked = await caller.projection.computeCoastFireSimulation({
        peekOnly: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.computedAt).not.toBeNull();
      expect(mcRuns.count).toBe(runsAfterReal);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(rowsAfterReal.length);
    } finally {
      cleanup();
    }
  });
});

describe("projection router — the saved Trials and Tax Mode feed every Simulation", () => {
  cannedSimulation();
  function seedSimulation(db: BetterSQLite3Database<typeof sqliteSchema>) {
    seedFullProjectionData(db);
    seedAssetClasses(db);
    seedCorrelations(db);
    seedGlidePath(db);
    mcRuns.trialCounts = [];
  }
  const runsFrom = (index: number) => [
    ...new Set(mcRuns.trialCounts.slice(index)),
  ];

  it("never saved: the page's run, Coast FIRE and an age check all run 500 trials on Advanced", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedSimulation(db);
      const run = await caller.projection.computeSimulation({});
      expect(run.simulationInputs?.taxMode).toBe("advanced");
      await caller.projection.computeCoastFireSimulation({});
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(runsFrom(0)).toEqual([500]);
    } finally {
      cleanup();
    }
  });

  it("two saves merge, and every Simulation and the reading follow them", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedSimulation(db);
      await caller.projection.updateSimulationRunSettings({ numTrials: 1000 });
      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      const run = await caller.projection.computeSimulation({});
      expect(run.simulationInputs?.taxMode).toBe("simple");
      expect(run.result?.numTrials).toBeDefined();
      const verdict = await caller.projection.readings.getPlanVerdict({});
      expect(verdict.run.status).toBe("ran");
      await caller.projection.computeCoastFireSimulation({});
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(runsFrom(0)).toEqual([1000]);
    } finally {
      cleanup();
    }
  });

  it("Coast FIRE's search runs again at a new trial count, and reads its cache at the same one", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedSimulation(db);
      await caller.projection.computeCoastFireSimulation({});
      const runsAt500 = mcRuns.count;
      await caller.projection.computeCoastFireSimulation({});
      expect(mcRuns.count).toBe(runsAt500);
      const before = mcRuns.trialCounts.length;
      await caller.projection.updateSimulationRunSettings({ numTrials: 2500 });
      const again = await caller.projection.computeCoastFireSimulation({});
      expect(again.result).not.toBeNull();
      expect(runsFrom(before)).toEqual([2500]);
    } finally {
      cleanup();
    }
  });

  it("Coast FIRE in Simple runs retirement money as one tax-free pot, as the page's run does", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedSimulation(db);
      const filingStatus = () =>
        (mcRuns.engineInputs.at(-1) as Record<string, unknown>).filingStatus;
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(filingStatus()).toBeDefined();
      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      // Simple's pot pays no table-based tax: it files no return.
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(filingStatus()).toBeUndefined();
      await caller.projection.computeSimulation({});
      expect(filingStatus()).toBeUndefined();
    } finally {
      cleanup();
    }
  });

  it("the strategy comparison keeps its 200 trials and follows the saved Tax Mode", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedSimulation(db);
      const comparisonFilings = () =>
        mcRuns.engineInputs
          .filter((_, i) => mcRuns.trialCounts[i] === 200)
          .map((e) => (e as Record<string, unknown>).filingStatus);
      mcRuns.engineInputs = [];
      await caller.projection.computeStrategyComparison();
      expect(runsFrom(0)).toEqual([200]);
      expect(comparisonFilings().length).toBeGreaterThan(0);
      expect(comparisonFilings().every((f) => f !== undefined)).toBe(true);

      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      mcRuns.trialCounts = [];
      mcRuns.engineInputs = [];
      await caller.projection.computeStrategyComparison();
      expect(runsFrom(0)).toEqual([200]);
      expect(comparisonFilings().length).toBeGreaterThan(0);
      expect(comparisonFilings().every((f) => f === undefined)).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("only someone with the scenario permission saves them, as the Simulation's other settings", async () => {
    const viewer = await createTestCaller(
      createViewerSessionWithPermissions([]),
    );
    const editor = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        viewer.caller.projection.updateSimulationRunSettings({
          numTrials: 1000,
        }),
      ).rejects.toThrow(/permission/i);
      await expect(
        editor.caller.projection.updateSimulationRunSettings({
          numTrials: 1000,
        }),
      ).resolves.toMatchObject({ numTrials: 1000 });
      await expect(
        editor.caller.projection.updateSimulationRunSettings({
          numTrials: 750,
        } as never),
      ).rejects.toThrow();
    } finally {
      viewer.cleanup();
      editor.cleanup();
    }
  });
});
