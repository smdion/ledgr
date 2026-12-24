/**
 * Shared helpers for benchmark tests.
 *
 * Provides input builders for deterministic engine and Monte Carlo tests,
 * plus tolerance constants calibrated against known platforms.
 */
import {
  withConsistentStart,
  makeAccumulationDefaults,
} from "../pure/fixtures/engine-fixtures";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import { arithmeticMean } from "@/lib/pure/simulation/random";
import { CLASS_CORRELATIONS } from "@/lib/config/class-correlations";
import { CLASS_HISTORY } from "@/lib/config/class-history";
import { capsFromBaseLimits, withCapsAge } from "../helpers/irs-limit-caps";
import { shippedTaxTables } from "../helpers/tax-data";
import { onePerson } from "../fixtures/engine-people";
import { engineInput, type FixtureInput } from "../pure/fixtures/engine-input";
import { expect } from "vitest";
import type {
  AcceptedRange,
  BenchmarkDraw,
  BenchmarkRun,
} from "@/lib/config/validation-benchmarks";

export const AS_OF = new Date("2026-03-01");

/** Trinity-style cases start on January 1 of their retirement year: year 0
 *  has all 12 months left, so it draws a whole year like every later one. */
export const TRINITY_AS_OF = new Date(AS_OF.getFullYear(), 0, 1);

/** The retirement and end years of a Trinity-style case that draws `years`
 *  whole years (the projection runs its end year): retired from year 0. */
export function trinityHorizon(years: number) {
  const firstDrawYear = TRINITY_AS_OF.getFullYear();
  return {
    retirementYear: firstDrawYear,
    projectionEndYear: firstDrawYear + years - 1,
  };
}

// ---------------------------------------------------------------------------
// Tolerances
// ---------------------------------------------------------------------------

export const TOLERANCES = {
  /** ±15% for large balance comparisons. */
  balancePercent: 0.15,
  /** ±$50k absolute for large balances. */
  balanceDollar: 50_000,
  /** ±2 percentage points for tax rate comparisons. */
  taxRate: 0.02,
  /** ±2 percentage points for return rate assumptions. */
  returnRate: 0.02,
  /** ±5 percentage points for glide path allocation checks. */
  allocationPct: 0.05,
};

// ---------------------------------------------------------------------------
// Common account categories and defaults
// ---------------------------------------------------------------------------

const EMPTY_ACCOUNT_BALANCES = {
  "401k": { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
  "403b": { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
  hsa: { structure: "single_bucket" as const, balance: 0 },
  ira: { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
  brokerage: { structure: "basis_tracking" as const, balance: 0, basis: 0 },
};

const ZERO_LIMITS = { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 };
const ZERO_MATCH = { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 };

const DEFAULT_DECUMULATION = {
  withdrawalRate: 0.04,
  withdrawalRoutingMode: "waterfall" as const,
  withdrawalOrder: [
    "401k" as const,
    "403b" as const,
    "ira" as const,
    "brokerage" as const,
    "hsa" as const,
  ],
  withdrawalSplits: {
    "401k": 0.35,
    "403b": 0,
    ira: 0.25,
    brokerage: 0.3,
    hsa: 0.1,
  },
  withdrawalTaxPreference: {
    "401k": "traditional" as const,
    ira: "traditional" as const,
  },
  distributionTaxRates: {
    rothBracketOverlay: true,
    ...shippedTaxTables(),
    traditionalFallbackRate: 0.22,
    roth: 0,
    hsa: 0,
    brokerage: 0.15,
  },
};

// ---------------------------------------------------------------------------
// Input builders
// ---------------------------------------------------------------------------

/**
 * Minimal engine input for testing pure compound growth.
 * Zero contributions, zero tax, zero SS — just lump-sum growth.
 */
export function makePureGrowthInput(
  overrides: Partial<FixtureInput> = {},
): ProjectionInput {
  // The one person is the age the fixture states.
  const currentAge = overrides.currentAge ?? 35;
  return withConsistentStart(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0,
        accountSplits: { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 1 },
        taxSplits: {},
      }),
      decumulationDefaults: {
        ...DEFAULT_DECUMULATION,
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0,
          roth: 0,
          hsa: 0,
          brokerage: 0,
        },
      },
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge,
      people: onePerson(AS_OF.getFullYear() - currentAge),
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 0,
      salaryGrowthRate: 0,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: ZERO_LIMITS,
        currentAge: 35,
      }),
      limitGrowthRate: 0,
      employerMatchRateByCategory: ZERO_MATCH,
      startingBalances: {
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: 100000,
        afterTaxBasis: 100000,
      },
      startingAccountBalances: {
        ...EMPTY_ACCOUNT_BALANCES,
        brokerage: {
          structure: "basis_tracking",
          balance: 100000,
          basis: 100000,
        },
      },
      annualExpenses: 0,
      decumulationAnnualExpenses: 0,
      inflationRate: 0,
      returnRates: [{ label: "7%", rate: 0.07 }],
      socialSecurityAnnual: 0,
      ssStartAge: 67,
      asOfDate: AS_OF,
      ...overrides,
    }),
    overrides,
  );
}

/**
 * Trinity Study scenario: retirement-only, single bucket, no tax, no SS.
 * Designed to match Trinity Study / cFIREsim assumptions for direct comparison:
 * as of January 1, drawing 30 whole years (another horizon: `trinityHorizon`).
 */
export function makeTrinityInput(
  overrides: Partial<FixtureInput> = {},
): ProjectionInput {
  const withdrawalRate = overrides.decumulationDefaults?.withdrawalRate ?? 0.04;
  const startingBalance = 1_000_000;
  // The one person is the age the fixture states.
  const currentAge = overrides.currentAge ?? 65;
  return engineInput(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0,
        accountSplits: { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 1 },
        taxSplits: {},
      }),
      decumulationDefaults: {
        ...DEFAULT_DECUMULATION,
        withdrawalRate,
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0,
          roth: 0,
          hsa: 0,
          brokerage: 0,
        },
      },
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge,
      people: onePerson(TRINITY_AS_OF.getFullYear() - currentAge),
      ...trinityHorizon(30),
      currentSalary: 0,
      salaryGrowthRate: 0,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: ZERO_LIMITS,
        currentAge: 65,
      }),
      limitGrowthRate: 0,
      employerMatchRateByCategory: ZERO_MATCH,
      startingBalances: {
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: startingBalance,
        afterTaxBasis: startingBalance,
      },
      startingAccountBalances: {
        ...EMPTY_ACCOUNT_BALANCES,
        brokerage: {
          structure: "basis_tracking",
          balance: startingBalance,
          basis: startingBalance,
        },
      },
      annualExpenses: startingBalance * withdrawalRate,
      decumulationAnnualExpenses: startingBalance * withdrawalRate,
      inflationRate: BENCHMARK_INFLATION,
      returnRates: [{ label: "7%", rate: 0.07 }],
      socialSecurityAnnual: 0,
      ssStartAge: 99,
      asOfDate: TRINITY_AS_OF,
      ...overrides,
    }),
  );
}

/**
 * Standard test fixture matching engine-snapshot.test.ts defaults.
 * Age 35, retire 65, end 90, $150k salary, $72k expenses.
 */
export function makeStandardInput(
  overrides: Partial<FixtureInput> = {},
): ProjectionInput {
  // The one person is the age the fixture states.
  const currentAge = overrides.currentAge ?? 35;
  return withConsistentStart(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        accountSplits: {
          "401k": 0.4,
          "403b": 0,
          hsa: 0.1,
          ira: 0.15,
          brokerage: 0.35,
        },
      }),
      decumulationDefaults: DEFAULT_DECUMULATION,
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge,
      people: onePerson(AS_OF.getFullYear() - currentAge),
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 150000,
      salaryGrowthRate: 0.03,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: {
          "401k": 23500,
          "403b": 23500,
          hsa: 4300,
          ira: 7000,
          brokerage: 0,
        },
        catchupLimits: {
          "401k": 7500,
          ira: 1000,
          hsa: 1000,
          "401k_super": 11250,
        },
        currentAge: 35,
      }),
      limitGrowthRate: 0.02,

      employerMatchRateByCategory: {
        "401k": 0.03,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: {
        preTax: 110000,
        taxFree: 40000,
        hsa: 15000,
        afterTax: 30000,
        afterTaxBasis: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 80000,
          roth: 20000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 30000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 30000,
          basis: 20000,
        },
      },
      annualExpenses: 72000,
      decumulationAnnualExpenses: 72000,
      inflationRate: 0.025,
      returnRates: [{ label: "7%", rate: 0.07 }],
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
      asOfDate: AS_OF,
      ...overrides,
    }),
    overrides,
  );
}

// ---------------------------------------------------------------------------
// Monte Carlo helpers
// ---------------------------------------------------------------------------

/** The shipped asset classes (class-history.ts), International Bonds aside, as the engine takes
 *  them: each compounds at its market history's growth above inflation. */
export const ASSET_CLASSES = (
  ["US Equities", "International Equities", "US Bonds", "TIPS", "Cash"] as const
).map((name, i) => {
  const { compounded, volatility: stdDev } = CLASS_HISTORY[name];
  return {
    id: i + 1,
    name,
    meanReturn: arithmeticMean(compounded, stdDev),
    stdDev,
  };
});

/** The inflation the Trinity and cFIREsim scenarios run at. */
export const BENCHMARK_INFLATION = 0.03;

/** Historical returns for the Trinity Study and cFIREsim comparisons, as published:
 *  stocks from Damodaran's histretSP (S&P 500 incl. dividends, 1928-2025, arithmetic
 *  mean and sample SD), bonds a Ledgr estimate. Both include inflation. */
const PUBLISHED_HISTORICAL = [
  { id: 1, name: "US Equities", meanReturn: 0.118547, stdDev: 0.194034 },
  { id: 3, name: "US Bonds", meanReturn: 0.055, stdDev: 0.05 },
];

/** The same classes above the scenarios' inflation, as the engine reads a class figure:
 *  it adds the plan's inflation once (the restatement `classesAtReturnSource` applies). */
export const HISTORICAL_CLASSES = PUBLISHED_HISTORICAL.map((c) => ({
  ...c,
  meanReturn: (1 + c.meanReturn) / (1 + BENCHMARK_INFLATION) - 1,
  stdDev: c.stdDev / (1 + BENCHMARK_INFLATION),
}));

/** The shipped correlations (class-correlations.ts) between those classes. */
export const CORRELATIONS = CLASS_CORRELATIONS.flatMap(
  ([a, b, correlation]) => {
    const classA = ASSET_CLASSES.find((c) => c.name === a);
    const classB = ASSET_CLASSES.find((c) => c.name === b);
    return classA && classB
      ? [{ classAId: classA.id, classBId: classB.id, correlation }]
      : [];
  },
);

/** Hybrid glide path: Vanguard TDF accumulation + FIRE retirement (50% equity floor). Matches projection.ts Default preset. */
export const CURRENT_GLIDE_PATH = [
  { age: 25, allocations: { 1: 0.6, 2: 0.3, 3: 0.07, 4: 0.02, 5: 0.01 } },
  { age: 35, allocations: { 1: 0.57, 2: 0.3, 3: 0.09, 4: 0.03, 5: 0.01 } },
  { age: 45, allocations: { 1: 0.52, 2: 0.25, 3: 0.15, 4: 0.06, 5: 0.02 } },
  { age: 55, allocations: { 1: 0.42, 2: 0.21, 3: 0.24, 4: 0.08, 5: 0.05 } },
  { age: 65, allocations: { 1: 0.4, 2: 0.2, 3: 0.25, 4: 0.09, 5: 0.06 } },
  { age: 75, allocations: { 1: 0.37, 2: 0.18, 3: 0.27, 4: 0.11, 5: 0.07 } },
  { age: 85, allocations: { 1: 0.33, 2: 0.17, 3: 0.27, 4: 0.13, 5: 0.1 } },
];

/** Simple 50/50 stock/bond glide path for Trinity comparisons. */
export function make5050GlidePath() {
  return [
    { age: 0, allocations: { 1: 0.5, 3: 0.5 } },
    { age: 120, allocations: { 1: 0.5, 3: 0.5 } },
  ];
}

/** Simple 75/25 stock/bond glide path for cFIREsim comparisons. */
export function make7525GlidePath() {
  return [
    { age: 0, allocations: { 1: 0.75, 3: 0.25 } },
    { age: 120, allocations: { 1: 0.75, 3: 0.25 } },
  ];
}

/** Build a MonteCarloInput from an engine input + MC params. */
export function makeMCInput(
  engineInput: ProjectionInput,
  opts: {
    numTrials?: number;
    seed?: number;
    assetClasses?: {
      id: number;
      name: string;
      meanReturn: number;
      stdDev: number;
    }[];
    correlations?: {
      classAId: number;
      classBId: number;
      correlation: number;
    }[];
    glidePath?: { age: number; allocations: Record<number, number> }[];
    inflationRisk?: { meanRate: number; stdDev: number };
  } = {},
): MonteCarloInput {
  return {
    engineInput,
    numTrials: opts.numTrials ?? 5000,
    seed: opts.seed ?? 42,
    assetClasses: opts.assetClasses ?? ASSET_CLASSES,
    correlations: opts.correlations ?? CORRELATIONS,
    glidePath: opts.glidePath ?? CURRENT_GLIDE_PATH,
    inflationRisk: opts.inflationRisk,
  };
}

// ---------------------------------------------------------------------------
// Benchmark cases (src/lib/config/validation-benchmarks.ts)
// ---------------------------------------------------------------------------

/** Stocks and bonds in the historical runs: slightly opposed. */
export const STOCK_BOND_CORRELATIONS = [
  { classAId: 1, classBId: 3, correlation: -0.1 },
];

/** A waterfall at `withdrawalRate`: brokerage alone, or split across the
 *  accounts with Traditional preferred; no tax on the draws themselves. */
function drawDefaults(
  draw: Exclude<BenchmarkDraw, "default">,
  withdrawalRate: number,
): FixtureInput["decumulationDefaults"] {
  return {
    withdrawalRate,
    withdrawalRoutingMode: "waterfall",
    withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    withdrawalSplits:
      draw === "brokerageOnly"
        ? { "401k": 0, "403b": 0, ira: 0, brokerage: 1, hsa: 0 }
        : { "401k": 0.35, "403b": 0, ira: 0.25, brokerage: 0.3, hsa: 0.1 },
    withdrawalTaxPreference:
      draw === "brokerageOnly"
        ? {}
        : { "401k": "traditional", ira: "traditional" },
    distributionTaxRates: {
      rothBracketOverlay: true,
      ...shippedTaxTables(),
      traditionalFallbackRate: 0,
      roth: 0,
      hsa: 0,
      brokerage: 0,
    },
  };
}

/** A start of `balance` in one brokerage account at `age`. */
function brokerageStart({ age, balance }: { age: number; balance: number }) {
  return {
    currentAge: age,
    startingBalances: {
      preTax: 0,
      taxFree: 0,
      hsa: 0,
      afterTax: balance,
      afterTaxBasis: balance,
    },
    startingAccountBalances: {
      "401k": {
        structure: "roth_traditional" as const,
        traditional: 0,
        roth: 0,
      },
      "403b": {
        structure: "roth_traditional" as const,
        traditional: 0,
        roth: 0,
      },
      hsa: { structure: "single_bucket" as const, balance: 0 },
      ira: { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
      brokerage: {
        structure: "basis_tracking" as const,
        balance,
        basis: balance,
      },
    },
  };
}

/** The engine input of a benchmark run: a Trinity-style retiree spending
 *  `withdrawalRate` of the start in year one. */
export function benchmarkEngineInput(run: BenchmarkRun): ProjectionInput {
  const spending = (run.start?.balance ?? 1_000_000) * run.withdrawalRate;
  return makeTrinityInput({
    ...(run.start ? brokerageStart(run.start) : {}),
    ...trinityHorizon(run.years),
    ...(run.draw === "default"
      ? {}
      : { decumulationDefaults: drawDefaults(run.draw, run.withdrawalRate) }),
    annualExpenses: spending,
    decumulationAnnualExpenses: spending,
  });
}

/** The seeded Simulation input of a benchmark run. */
export function benchmarkMCInput(run: BenchmarkRun): MonteCarloInput {
  const { returns } = run;
  const historical = returns.kind === "historical";
  return makeMCInput(benchmarkEngineInput(run), {
    numTrials: run.trials,
    seed: 42,
    assetClasses: historical ? HISTORICAL_CLASSES : ASSET_CLASSES,
    correlations: historical ? STOCK_BOND_CORRELATIONS : CORRELATIONS,
    glidePath: !historical
      ? CURRENT_GLIDE_PATH
      : returns.stockShare === 0.5
        ? make5050GlidePath()
        : make7525GlidePath(),
    inflationRisk: run.inflationRisk ?? undefined,
  });
}

/** A benchmark run's name in a test title: "4% SWR, 50/50, 30yr". */
export function benchmarkRunName(run: BenchmarkRun): string {
  const mix =
    run.returns.kind === "historical"
      ? `${run.returns.stockShare * 100}/${100 - run.returns.stockShare * 100}`
      : "shipped mix";
  return `${run.withdrawalRate * 100}% SWR, ${mix}, ${run.years}yr`;
}

/** Asserts `value` meets every limit of `range`. */
export function expectWithin(value: number, range: AcceptedRange): void {
  if (range.above !== undefined) expect(value).toBeGreaterThan(range.above);
  if (range.atLeast !== undefined)
    expect(value).toBeGreaterThanOrEqual(range.atLeast);
  if (range.below !== undefined) expect(value).toBeLessThan(range.below);
  if (range.atMost !== undefined)
    expect(value).toBeLessThanOrEqual(range.atMost);
}
