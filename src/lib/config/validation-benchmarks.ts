/** The benchmark cases Methodology → Validation lists. The benchmark tests
 *  (tests/benchmarks/) build each case's run from these fields and assert its
 *  bounds, so the page shows what the tests check. */

/** Bounds on a result: every limit given must hold. */
export type AcceptedRange = {
  above?: number;
  atLeast?: number;
  below?: number;
  atMost?: number;
};

/** How a run's withdrawals are routed. `default` keeps the fixture's own
 *  defaults; the other two set a waterfall at the case's rate. */
export type BenchmarkDraw = "default" | "brokerageOnly" | "split";

/** The inputs of one seeded Simulation run on a retirement-only household. */
export type BenchmarkRun = {
  /** First-year spending as a share of the starting balance. */
  withdrawalRate: number;
  years: number;
  trials: number;
  /** `historical`: Damodaran's stocks and a bond estimate on a fixed stock
   *  share. `shipped`: Ledgr's classes on its default glide path. */
  returns: { kind: "historical"; stockShare: 0.5 | 0.75 } | { kind: "shipped" };
  draw: BenchmarkDraw;
  inflationRisk: { meanRate: number; stdDev: number } | null;
  /** A start other than $1M at 65. */
  start?: { age: number; balance: number };
};

export type SuccessRateCase = BenchmarkRun & {
  id: string;
  suite:
    | "trinity"
    | "cfiresim"
    | "sweep"
    | "shipped"
    | "sensitivityRate"
    | "sensitivityYears";
  /** The outside source's published success rate, as it states it. */
  published: string | null;
  /** The success rates (shares) the test accepts. */
  accepts: AcceptedRange;
};

const CFIRESIM_INFLATION = { meanRate: 0.03, stdDev: 0.012 };

const trinity = (
  withdrawalRate: number,
  stockShare: 0.5 | 0.75,
  draw: BenchmarkDraw,
): BenchmarkRun => ({
  withdrawalRate,
  years: 30,
  trials: 5000,
  returns: { kind: "historical", stockShare },
  draw,
  inflationRisk: null,
});

const sweep = (withdrawalRate: number): BenchmarkRun => ({
  withdrawalRate,
  years: 30,
  trials: 5000,
  returns: { kind: "historical", stockShare: 0.75 },
  draw: "split",
  inflationRisk: CFIRESIM_INFLATION,
});

const shipped = (withdrawalRate: number): BenchmarkRun => ({
  ...sweep(withdrawalRate),
  returns: { kind: "shipped" },
  inflationRisk: { meanRate: 0.025, stdDev: 0.012 },
});

/** The sensitivity suite's runs: its tests sweep a grid of rates and of
 *  horizons from these, and assert the cases below at their points. */
const sensitivityRateRun = (withdrawalRate: number): BenchmarkRun => ({
  withdrawalRate,
  years: 30,
  trials: 3000,
  returns: { kind: "historical", stockShare: 0.75 },
  draw: "brokerageOnly",
  inflationRisk: null,
});
const sensitivityHorizonRun = (years: number): BenchmarkRun => ({
  ...sensitivityRateRun(0.04),
  years,
  draw: "default",
});

/** Every success-rate bound the benchmark tests assert, in page order. */
export const SUCCESS_RATE_CASES: readonly SuccessRateCase[] = [
  {
    id: "trinity-4",
    suite: "trinity",
    ...trinity(0.04, 0.5, "default"),
    published: "~95%",
    accepts: { above: 0.82, atMost: 1 },
  },
  {
    id: "trinity-3",
    suite: "trinity",
    ...trinity(0.03, 0.5, "brokerageOnly"),
    published: "~100%",
    accepts: { atLeast: 0.97 },
  },
  {
    id: "trinity-6",
    suite: "trinity",
    ...trinity(0.06, 0.5, "brokerageOnly"),
    published: "~55–70%",
    accepts: { atLeast: 0.35, below: 0.93 },
  },
  {
    id: "trinity-4-75",
    suite: "trinity",
    ...trinity(0.04, 0.75, "default"),
    published: "~95–96%",
    accepts: { above: 0.85, atMost: 1 },
  },
  {
    id: "cfiresim-4",
    suite: "cfiresim",
    ...trinity(0.04, 0.75, "default"),
    trials: 10000,
    inflationRisk: CFIRESIM_INFLATION,
    published: "~95–96%",
    accepts: { above: 0.87, atMost: 1 },
  },
  {
    id: "cfiresim-325-40",
    suite: "cfiresim",
    ...trinity(0.0325, 0.75, "default"),
    years: 40,
    trials: 10000,
    inflationRisk: CFIRESIM_INFLATION,
    start: { age: 55, balance: 2_770_000 },
    published: "~96–98%",
    accepts: { above: 0.88 },
  },
  {
    id: "sweep-4",
    suite: "sweep",
    ...sweep(0.04),
    published: "~95–96%",
    accepts: { above: 0.87, atMost: 1 },
  },
  {
    id: "sweep-5",
    suite: "sweep",
    ...sweep(0.05),
    published: "~76–82%",
    accepts: { above: 0.68, below: 0.9 },
  },
  {
    id: "sweep-6",
    suite: "sweep",
    ...sweep(0.06),
    published: "~52–60%",
    accepts: { above: 0.44, below: 0.68 },
  },
  {
    id: "shipped-3",
    suite: "shipped",
    ...shipped(0.03),
    published: null,
    accepts: { above: 0.85 },
  },
  {
    id: "shipped-4",
    suite: "shipped",
    ...shipped(0.04),
    published: null,
    accepts: { above: 0.5, below: 1 },
  },
  {
    id: "sensitivity-rate-3",
    suite: "sensitivityRate",
    ...sensitivityRateRun(0.03),
    published: null,
    accepts: { above: 0.97 },
  },
  {
    id: "sensitivity-rate-4",
    suite: "sensitivityRate",
    ...sensitivityRateRun(0.04),
    published: null,
    accepts: { above: 0.85 },
  },
  {
    id: "sensitivity-rate-6",
    suite: "sensitivityRate",
    ...sensitivityRateRun(0.06),
    published: null,
    accepts: { below: 0.9 },
  },
  {
    id: "sensitivity-years-20",
    suite: "sensitivityYears",
    ...sensitivityHorizonRun(20),
    published: null,
    accepts: { above: 0.95 },
  },
  {
    id: "sensitivity-years-40",
    suite: "sensitivityYears",
    ...sensitivityHorizonRun(40),
    published: null,
    accepts: { above: 0.7 },
  },
];

/** The cases of one suite, in page order. */
export function successRateCases(
  suite: SuccessRateCase["suite"],
): readonly SuccessRateCase[] {
  return SUCCESS_RATE_CASES.filter((c) => c.suite === suite);
}

/** The fixed-return checks against hand-worked formulas. `expected` is the
 *  formula's answer; `accepts` bounds the engine's figure, in `unit`s. */
export const FINANCIAL_MATH_CASES = [
  {
    id: "compound-growth",
    label: "Compound growth",
    input: "$100k @ 7%, 10yr",
    unit: "dollars",
    expected: 100000 * Math.pow(1.07, 10),
    accepts: {
      above: 100000 * Math.pow(1.07, 10) * 0.95,
      below: 100000 * Math.pow(1.07, 10) * 1.05,
    },
  },
  {
    id: "rule-of-72",
    label: "Rule of 72",
    input: "$100k @ 10%, 7yr",
    unit: "dollars",
    expected: 200000,
    accepts: { above: 180000, below: 220000 },
  },
  {
    id: "salary-growth",
    label: "Salary growth",
    input: "$150k @ 3%, 30yr",
    unit: "dollars",
    expected: 150000 * Math.pow(1.03, 30),
    accepts: {
      above: 150000 * Math.pow(1.03, 30) * 0.97,
      below: 150000 * Math.pow(1.03, 30) * 1.03,
    },
  },
  {
    id: "expense-inflation",
    label: "Expense inflation",
    input: "$72k @ 2.5%, 30yr",
    unit: "dollars",
    expected: 72000 * Math.pow(1.025, 30),
    accepts: {
      above: 72000 * Math.pow(1.025, 30) * 0.95,
      below: 72000 * Math.pow(1.025, 30) * 1.05,
    },
  },
  {
    id: "simple-depletion",
    label: "Simple depletion",
    input: "$1M at 65, $40k/yr, 0%",
    unit: "age",
    expected: 90,
    accepts: { atLeast: 88, atMost: 92 },
  },
] as const satisfies readonly {
  id: string;
  label: string;
  input: string;
  unit: "dollars" | "age";
  expected: number;
  accepts: AcceptedRange;
}[];

export type FinancialMathCaseId = (typeof FINANCIAL_MATH_CASES)[number]["id"];

/** The Simulation's statistical checks that carry a bound. */
export const SIMULATION_STATISTICS = {
  /** Trials behind the distribution checks (skew, percentile order, spread). */
  distributionTrials: 3000,
  /** Terminal balance p90 ÷ p10 over 30 years. */
  spread: { atLeast: 3, atMost: 30 },
  /** Success rate at `fewer` trials against `more`: the gap, as a share. */
  convergence: { fewer: 1000, more: 5000, gap: { below: 0.03 } },
} as const satisfies {
  distributionTrials: number;
  spread: AcceptedRange;
  convergence: { fewer: number; more: number; gap: AcceptedRange };
};
