/**
 * Answer key, Simulation: the sampler's parts, percentiles, the plan judge,
 * today's dollars, the shipped presets and "vs budget"
 * (the private answer key, § Simulation; rules cited by SP id). Ids are the verdict's own, prefixed
 * `sim/`; the bracketed part is the docs/CALCULATIONS.md row.
 *
 * Every figure is worked by hand from the rule, never read from `src/`.
 * The slow statistical and replay cases (K2, K12, K13a, K13b, K14, K15)
 * run in the benchmark project:
 * `tests/benchmarks/answer-key-simulation-reference.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  ALL_IN_ONE,
  NO_CLAMP,
  STOCKS,
  BONDS,
  STOCK_BOND_CORRELATION,
  MIX_60_40,
  p2,
  retiree,
  type Retiree,
} from "../../fixtures/answer-key-simulation";
import {
  arithmeticMean,
  blendedReturnStats,
  buildCorrelationMatrix,
  choleskyDecomposition,
  portfolioMedianRate,
  createPRNG,
  interpolateAllocations,
} from "@/lib/pure/simulation/random";
import type { SystemGlidePathKey } from "@/lib/constants/glide-path";
import { limitedAges, publishedMix } from "@/lib/pure/simulation/published-mix";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import { percentile } from "@/lib/pure/simulation/trial-summary";
import { calculateProjection } from "@/lib/pure/engine";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { buildRiskNarrative } from "@/lib/pure/advice/report/risk-narrative";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";

/** `A × Bᵀ` for square matrices. */
function timesTranspose(a: number[][], b: number[][]): number[][] {
  return a.map((row) =>
    b.map((other) => row.reduce((s, x, k) => s + x * other[k]!, 0)),
  );
}

/** A Simulation that can't vary: one class at a fixed return, no
 *  volatility, no inflation spread, so every trial is the same path and
 *  the figures can be worked by hand. */
function flatSimulation(h: Retiree, rate: number): MonteCarloInput {
  return {
    engineInput: retiree(h),
    numTrials: 5,
    seed: 1,
    assetClasses: [{ id: 1, name: "One", meanReturn: rate, stdDev: 0 }],
    correlations: [],
    glidePath: ALL_IN_ONE,
    ...NO_CLAMP,
  };
}

// ---------------------------------------------------------------------------
// The sampler's parts (random.ts)
// ---------------------------------------------------------------------------

describe("answer key: seeded draws, Cholesky and blend moments", () => {
  it("sim/K1 [SIM-01] Mulberry32 matches the published reference outputs", () => {
    // SP-61: bryc's Mulberry32 ("PRNGs" page, the reference code Ledgr
    // copies), first three outputs from seeds 1 and 12345, exact (the
    // algorithm is integer arithmetic ÷ 2^32, so there's nothing to round).
    const first3 = (seed: number) => {
      const g = createPRNG(seed);
      return [g(), g(), g()];
    };
    expect(first3(1)).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ]);
    expect(first3(12345)).toEqual([
      0.9797282677609473, 0.3067522644996643, 0.484205421525985,
    ]);
  });

  it("sim/K3 [SIM-03] a positive-definite matrix factors back to itself", () => {
    // SP-53, SP-55: L lower-triangular with L·Lᵀ = A. By hand: L00 = 1,
    // L10 = .8, L11 = √(1 − .64) = .6, L20 = .3, L21 = (−.3 − .24)/.6 =
    // −.9, L22 = √(1 − .09 − .81) = √.1. Checked through L·Lᵀ within 1e-12,
    // so the test doesn't depend on the factor's own rounding.
    const a = [
      [1, 0.8, 0.3],
      [0.8, 1, -0.3],
      [0.3, -0.3, 1],
    ];
    const l = choleskyDecomposition(a);
    expect(l[1]![1]).toBeCloseTo(0.6, 12);
    expect(l[2]![1]).toBeCloseTo(-0.9, 12);
    expect(l[2]![2]).toBeCloseTo(Math.sqrt(0.1), 12);
    const back = timesTranspose(l, l);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        expect(Math.abs(back[i]![j]! - a[i]![j]!)).toBeLessThanOrEqual(1e-12);
  });

  // K4: SP-53/54. By hand on [[1,.9,.9],[.9,1,−.9],[.9,−.9,1]]: L00 = 1,
  // L10 = .9, L11 = √.19, L20 = .9, L21 = (−.9 − .81)/√.19 = −3.92301,
  // pivot 1 − .81 − 15.39 = −15.2 < 0: not positive semidefinite (smallest
  // eigenvalue −0.8, spec Appendix B), so the factor doesn't exist. Clamping
  // the pivot to 0 would give row 3 of L·Lᵀ = .81 + 1.71²/.19 = 16.2
  // instead of 1: class 3 drawn with 16.2 times its variance.
  const NOT_PSD = [
    [1, 0.9, 0.9],
    [0.9, 1, -0.9],
    [0.9, -0.9, 1],
  ];
  it("sim/K4 [SIM-03] a matrix that isn't positive semidefinite is refused", () => {
    expect(() => choleskyDecomposition(NOT_PSD)).toThrow(/semi-?definite|PSD/i);
  });

  it("sim/K5 [SIM-04] 60/40 blend: mean 8.00%, volatility 11.292%", () => {
    // SP-10: R_p = Σ wᵢRᵢ, so E[r_p] = .6 × .10 + .4 × .05 = .0800 and
    // Var = wᵀCw on the simple returns. Each class is log-normal (SP-4):
    // σ²ᵢ = ln(1 + sᵢ²/(1+aᵢ)²) = .0264246 (stocks), .0044346 (bonds).
    // With normal-space correlation ρ = .05037 (simple-return .05, § 8),
    // Cov = (1.10)(1.05)(exp(ρ σ₁σ₂) − 1) = 1.155 × (exp(.05037 ×
    // .0108252) − 1) = .00062995. Var = .36 × .0324 + .16 × .0049 + 2 ×
    // .24 × .00062995 = .0127504; volatility √.0127504 = .112918 (spec:
    // 11.292%).
    const classes = [STOCKS, BONDS];
    const stats = blendedReturnStats(
      classes,
      buildCorrelationMatrix(classes, [
        { classAId: 1, classBId: 2, correlation: STOCK_BOND_CORRELATION },
      ]),
      MIX_60_40,
      65,
    );
    expect(stats).not.toBeNull();
    expect(Math.abs(stats!.expectedReturn - 0.08)).toBeLessThanOrEqual(1e-12);
    expect(Math.abs(stats!.volatility - 0.11292)).toBeLessThanOrEqual(5e-6);
  });

  it("sim/K6 [SIM-18] 60/40 median rate: 7.4145%, not Σ w·G's 7.041%", () => {
    // An uncentred Simulation run compounds at the mix's median rate.
    // K5's moments, mean .08 and variance .0127504, read as a log-normal:
    // s² = ln(1 + .0127504 / 1.08²) = .0108721; m = ln 1.08 − s²/2 =
    // .0769610 − .0054360 = .0715250; e^m − 1 = .074145. The skeptic's 4M
    // draws give exp(E ln(1 + R_p)) − 1 = 7.408% ± .005% (D5); this closed
    // form is within .01 point. Σ w·G = .6 × 8.5562% + .4 × 4.7674% = 7.041%.
    const classes = [STOCKS, BONDS];
    const rate = portfolioMedianRate(
      classes,
      buildCorrelationMatrix(classes, [
        { classAId: 1, classBId: 2, correlation: STOCK_BOND_CORRELATION },
      ]),
      { 1: 0.6, 2: 0.4 },
    );
    expect(Math.abs(rate - 0.074145)).toBeLessThanOrEqual(5e-6);
    expect(Math.abs(rate - 0.07408)).toBeLessThanOrEqual(1e-4);
  });
});

// ---------------------------------------------------------------------------
// Percentiles (Hyndman & Fan type 7)
// ---------------------------------------------------------------------------

describe("answer key: percentile bands", () => {
  it("sim/K8 [SIM-12] type 7 percentiles on hand rows", () => {
    // SP-29, R's default (Hyndman & Fan 1996, type 7): h = (n − 1)p, then
    // x[⌊h⌋] + (h − ⌊h⌋)(x[⌊h⌋+1] − x[⌊h⌋]), zero-based.
    // 100, 200, 300, 400, 1000: p10 h = .4 → 100 + .4 × 100 = 140;
    // p90 h = 3.6 → 400 + .6 × 600 = 760.
    // 10, 20, 30, 40: p25 h = .75 → 10 + .75 × 10 = 17.5;
    // p75 h = 2.25 → 30 + .25 × 10 = 32.5.
    const five = [100, 200, 300, 400, 1000];
    const four = [10, 20, 30, 40];
    expect(percentile(five, 10)).toBeCloseTo(140, 9);
    expect(percentile(five, 90)).toBeCloseTo(760, 9);
    expect(percentile(four, 25)).toBeCloseTo(17.5, 9);
    expect(percentile(four, 75)).toBeCloseTo(32.5, 9);
  });
});

// ---------------------------------------------------------------------------
// The plan judge (plan-outcome.ts) and today's dollars
// ---------------------------------------------------------------------------

describe("answer key: the plan judge and today's dollars", () => {
  it("sim/K10 [SIM-10] the money runs out exactly, $1 short, $5,000 short", () => {
    // SP-46, SP-40, D4. 0% return and 0% inflation: 30 start-of-year
    // withdrawals of 40,000 need exactly 30 × 40,000 = 1,200,000.
    // - 1,200,000: the last withdrawal leaves exactly $0 and no later year
    //   needs money (SP-46): success.
    // - 1,199,999: year 30 is $1 short; the materiality floor is
    //   max($50, 1% × 40,000) = $400 (decumulation-year.ts, DESIGN § Retirement
    //   money and Portfolio money; decision F7 keeps it), so $1 isn't material: success.
    // - 1,195,000: 1,195,000 − 29 × 40,000 = 35,000 left for year 30
    //   (2055, age 94), $5,000 short ≥ $400 with the money gone: fails,
    //   `depleted`.
    // The run's 30 rows end in its end year, 2055.
    const judge = (start: number) => {
      const r = calculateProjection(
        retiree({ start, spend: 40_000, years: 30, inflation: 0 }),
      );
      expect(r.projectionByYear).toHaveLength(30);
      return assessPlan(r);
    };
    expect(judge(1_200_000).succeeded).toBe(true);
    expect(judge(1_199_999).succeeded).toBe(true);
    const short = judge(1_195_000);
    expect(short.succeeded).toBe(false);
    expect(short.failureReason).toBe("depleted");
    expect(short.failureYear).toBe(2055);
  });

  // Invented retiree, 65 in 2026: no retirement money, a Retirement budget of 40,000, 30 years,
  // 3% inflation, Social Security $0. Nothing can be drawn, so 2026 at 65 already finds the
  // money gone with 40,000 due, under every strategy. A strategy that sizes its withdrawal from
  // the balance derives a need of 0 from a balance of 0, so the judge asks such a year for the
  // Retirement budget less Social Security: 40,000 − 0. That agrees with the Fixed-return plan's
  // own depletion age, 65.
  describe("sim/K17 [SIM-10] no retirement money runs out at 65 under every strategy", () => {
    const STRATEGIES = [
      "fixed",
      "forgo_inflation_after_loss",
      "rmd_spending",
      "guyton_klinger",
      "spending_decline",
      "constant_percentage",
      "endowment",
      "vanguard_dynamic",
      "vpw",
    ] as const;
    const BALANCE_SIZED = [
      "constant_percentage",
      "endowment",
      "vanguard_dynamic",
      "vpw",
    ] as const;
    type Strategy = (typeof STRATEGIES)[number];
    const NONE: Retiree = {
      start: 0,
      spend: 40_000,
      years: 30,
      inflation: 0.03,
    };
    const withStrategy = (h: Retiree, strategy: Strategy) => {
      const base = retiree(h);
      return {
        ...base,
        decumulationDefaults: {
          ...base.decumulationDefaults,
          withdrawalStrategy: strategy,
        },
      };
    };
    const simulate = (h: Retiree, strategy: Strategy) => {
      const r = calculateMonteCarlo({
        ...flatSimulation(h, 0.06),
        engineInput: withStrategy(h, strategy),
      });
      return { success: r.successRate, vsBudget: r.budgetStabilityRate };
    };

    it("sim/K17 [SIM-10] the plan judge says depleted at 65, as the Fixed-return plan does", () => {
      expect(
        calculateProjection(withStrategy(NONE, "fixed")).retirementDepletionAge,
      ).toBe(65);
      const verdicts = STRATEGIES.map((strategy) => {
        const outcome = assessPlan(
          calculateProjection(withStrategy(NONE, strategy)),
        );
        return [
          strategy,
          outcome.succeeded
            ? "held"
            : `${outcome.failureReason}@${outcome.failureAge}`,
        ];
      });
      expect(Object.fromEntries(verdicts)).toEqual(
        Object.fromEntries(STRATEGIES.map((s) => [s, "depleted@65"])),
      );
    });

    // With Social Security inside Constant Percentage's amount (`ssInAmount`), the amount is
    // still 4% of a balance of 0, so the year's need reads 0 − 0. The judge still asks for the
    // budget less Social Security: 40,000, due with no money, so it runs out at 65.
    it("sim/K17:ss-in-amount [SIM-10] Social Security inside the amount: depleted at 65", () => {
      const base = withStrategy(NONE, "constant_percentage");
      const outcome = assessPlan(
        calculateProjection({
          ...base,
          decumulationDefaults: {
            ...base.decumulationDefaults,
            strategyParams: {
              constant_percentage: {
                withdrawalPercent: 0.04,
                floorPercent: 0.9,
                ssInAmount: true,
              },
            },
          },
        }),
      );
      expect(
        outcome.succeeded
          ? "held"
          : `${outcome.failureReason}@${outcome.failureAge}`,
      ).toBe("depleted@65");
    });

    // Every trial is the same path (no volatility), and every one fails at 65, so Investment
    // Survival is 0 of 5. Social Security is $0, so nothing is delivered: "vs budget" 0 of 5.
    it("sim/K17:simulation [SIM-10] a balance-sized strategy's Simulation: Investment Survival 0, vs budget 0", () => {
      expect(
        Object.fromEntries(BALANCE_SIZED.map((s) => [s, simulate(NONE, s)])),
      ).toEqual(
        Object.fromEntries(
          BALANCE_SIZED.map((s) => [s, { success: 0, vsBudget: 0 }]),
        ),
      );
    });

    // With 5,000 at a flat 6%, each balance-sized strategy draws a share of the balance (VPW's
    // share stops at its cap, at most 20%), so the money never runs out: Investment Survival
    // 5 of 5. Its spending far under the budget is what "vs budget" shows. Fixed draws the
    // whole 5,000 in 2026 with 40,000 due: 0 of 5.
    it("sim/K17:5k [SIM-10] with 5,000, the money lasts under a balance-sized strategy and not under Fixed", () => {
      const small = { ...NONE, start: 5_000 };
      const strategies = [...BALANCE_SIZED, "fixed" as const];
      const success = strategies.map((s) => [s, simulate(small, s).success]);
      expect(Object.fromEntries(success)).toEqual({
        constant_percentage: 1,
        endowment: 1,
        vanguard_dynamic: 1,
        vpw: 1,
        fixed: 0,
      });
    });
  });

  describe("sim/K11 [SIM-13] today's dollars at the end of the row", () => {
    // SP-27, D3. Retired, Roth 1,000,000, spending 40,000 drawn at the
    // start of the year, a class at 5% above inflation, 3% inflation, no
    // spread, as of January 1 2026. The year's return is 1.05 × 1.03 − 1 =
    // 8.15% (the plan's inflation goes on top). 2026 row: (1,000,000 −
    // 40,000) × 1.0815 = 1,038,240 nominal, a balance measured on December
    // 31, one year from the as-of date. In today's dollars by its own date
    // (decision F3): 1,038,240 / 1.03 = 1,008,000.
    it("sim/K11 [SIM-13] the 2026 close reads 1,008,000 in today's dollars", () => {
      const r = calculateMonteCarlo(
        flatSimulation(
          { start: 1_000_000, spend: 40_000, years: 30, inflation: 0.03 },
          0.05,
        ),
      );
      expect(r.percentileBands[0]!.p50).toBe(1_038_240);
      expect(r.today.percentileBands[0]!.p50).toBe(1_008_000);
    });
  });

  it("sim/K9 [SIM-13] each trial is deflated by its own inflation: no spread left in today's dollars", () => {
    // SP-24. Each trial draws its own inflation around 3% (deviation 2%).
    // Roth 1,000,000, spending 40,000 a year that rises with the trial's
    // inflation, a return that only matches it. So every trial has the same
    // money in today's dollars: 1,000,000 − 40,000 × years, 960,000 at the
    // first close and 600,000 at the tenth, at every percentile. Deflating
    // the nominal percentiles by one price level would leave them apart.
    const r = calculateMonteCarlo({
      ...flatSimulation(
        { start: 1_000_000, spend: 40_000, years: 10, inflation: 0.03 },
        0,
      ),
      numTrials: 40,
      inflationRisk: { stdDev: 0.02 },
    });
    for (const [index, left] of [
      [0, 960_000],
      [9, 600_000],
    ] as const) {
      const nominal = r.percentileBands[index]!;
      expect(nominal.p95 - nominal.p5).toBeGreaterThan(10_000);
      const { p5, p50, p95 } = r.today.percentileBands[index]!;
      // A cent of rounding a year.
      cents({ p5, p50, p95 }, { p5: left, p50: left, p95: left }, 0.1);
    }
  });
});

// ---------------------------------------------------------------------------
// "vs budget" (spending-terms trace #13)
// ---------------------------------------------------------------------------

describe('answer key: "vs budget" compares delivered spending', () => {
  describe("sim/T5 [SIM-11] Fixed strategy, the money runs out in year 3", () => {
    // Trace #9/#13; decision "'vs budget' compares delivered spending, not
    // the strategy's target" (DECISIONS § Spending terms trace). Invented
    // household: Fixed strategy, Roth 100,000, Retirement budget 40,000 a
    // year, 0% return, no volatility, 0% inflation, 30 years. Every trial is
    // the same path. Start-of-year withdrawals:
    //   year 1 delivers 40,000 (60,000 left), year 2 40,000 (20,000 left),
    //   year 3 20,000 (all that's left), years 4-30 deliver 0.
    // The budget line stays 40,000 (0% inflation). "vs budget" counts a
    // trial stable when delivered spending is at least 75% of the budget
    // every retirement year (SIMULATION_SPENDING_STABILITY_THRESHOLD, Ledgr's
    // choice): year 3 is 20,000 / 40,000 = 50% and year 4 is 0%, so no
    // trial is stable: "vs budget" 0 of 5 = 0%, with year 3's ratio 0.5 and
    // year 4's 0.
    it("sim/T5 [SIM-11] a trial that runs dry reads what it delivered: 0% vs budget", () => {
      const r = calculateMonteCarlo(
        flatSimulation(
          { start: 100_000, spend: 40_000, years: 30, inflation: 0 },
          0,
        ),
      );
      const bands = r.spendingStabilityBands?.budgetRatio;
      expect({
        vsBudget: r.budgetStabilityRate,
        year3: bands?.[2]?.p50,
        year4: bands?.[3]?.p50,
      }).toEqual({ vsBudget: 0, year3: 0.5, year4: 0 });
    });

    // Invented household: Spending Decline (its default 2% real decline),
    // Roth 10,000,000, 0% return, no volatility. The balance never runs
    // short. Its Retirement budget stays 40,000 (0% inflation, no raise
    // set). Year n spends 40,000 × 0.98^(n − 1): year 15 is 0.98^14 =
    // 75.36% of it, over the 75% bar; year 16 is 0.98^15 = 73.86%, under
    // it. So "vs budget" is 100% for 15 years of retirement and 0% for 16.
    it.each([
      { years: 15, vsBudget: 1 },
      { years: 16, vsBudget: 0 },
    ])(
      "sim/T11 [SIM-11] Spending Decline over $years years reads $vsBudget vs budget",
      ({ years, vsBudget }) => {
        const sim = flatSimulation(
          { start: 10_000_000, spend: 40_000, years, inflation: 0 },
          0,
        );
        sim.engineInput.decumulationDefaults.withdrawalStrategy =
          "spending_decline";
        const r = calculateMonteCarlo(sim);
        expect({
          years: r.spendingStabilityBands?.budgetRatio.length,
          vsBudget: r.budgetStabilityRate,
        }).toEqual({ years, vsBudget });
      },
    );

    // The stability bands are labelled by the years they read: the
    // retirement years that spend, from the first one. Retired in 2020, the
    // plan starts in 2026 at 65, so the first band is 2026 at 65 (not the
    // retirement year, 2020 at 59), and there are 30 of them, one a year.
    it("sim/T5-labels [SIM-11] a household retired before the plan starts: the first stability band is 2026 at 65, 30 bands", () => {
      const sim = flatSimulation(
        { start: 2_000_000, spend: 40_000, years: 30, inflation: 0 },
        0,
      );
      const r = calculateMonteCarlo({
        ...sim,
        engineInput: { ...sim.engineInput, retirementYear: 2020 },
      });
      const bands = r.spendingStabilityBands?.budgetRatio ?? [];
      expect({
        year: bands[0]?.year,
        age: bands[0]?.age,
        count: bands.length,
      }).toEqual({ year: 2026, age: 65, count: 30 });
    });
  });

  describe("sim/SS [SIM-11] Social Security outgrows the budget: no year is cut", () => {
    // Invented retiree, 65 in 2026: Fixed strategy, Roth 1,000,000,
    // Retirement budget 40,000, 0% return, no volatility, inflation 3%
    // before retirement and 2% after, Social Security 39,000 a year from
    // 65 (today's dollars, grown at the general 3%). Single: provisional
    // income is half the benefit, 19,500 in 2026, under 25,000 (IRC
    // 86(c)(1)), and Roth draws aren't income, so the year's tax is 0.
    // Draws (budget − SS, each the year's target):
    //   2026: 40,000 − 39,000 = 1,000
    //   2027: 40,000 × 1.02 − 39,000 × 1.03 = 40,800 − 40,170 = 630
    //   2028: 41,616 − 41,375.10 = 240.90
    //   2029: 42,448.32 − 42,616.35 < 0, so the target and the draw are 0
    // and Social Security stays above the budget (1.03 > 1.02). The
    // balance stays near 998,000: nothing runs out and every year delivers
    // its budget, so every trial is stable: "vs budget" 100%.
    it("sim/SS [SIM-11] every trial is stable and succeeds", () => {
      const h = {
        start: 1_000_000,
        spend: 40_000,
        years: 30,
        inflation: 0.03,
      };
      const r = calculateMonteCarlo({
        ...flatSimulation(h, 0),
        engineInput: {
          ...retiree(h),
          postRetirementRaise: 0.02,
          socialSecurityEntries: [
            {
              personId: 1,
              personName: "Ann",
              birthYear: 1961,
              startAge: 65,
              annualAmount: 39_000,
            },
          ],
        },
      });
      expect({
        success: r.successRate,
        vsBudget: r.budgetStabilityRate,
      }).toEqual({ success: 1, vsBudget: 1 });
    });
  });

  // Invented household: Fixed strategy, Roth 2,000,000, Retirement budget
  // 40,000, 0% return and inflation, 10 years from 65. Social Security of
  // 50,000 starts at 70 and covers the budget, so from 70 the strategy asks
  // nothing of the portfolio and draws 0. Years 65-69 draw and spend 40,000
  // of a 40,000 budget: ratio 1. Years 70-74 spend the same 40,000 out of
  // Social Security, with no unmet need: ratio 1, no breach. So 10 bands,
  // every median 1, 0 breached years, and every trial is stable:
  // "vs budget" 5 of 5 = 100%.
  it("sim/T6 [SIM-11] a year Social Security covers, with no draw, reads 100% and breaches nothing", () => {
    const sim = flatSimulation(
      { start: 2_000_000, spend: 40_000, years: 10, inflation: 0 },
      0,
    );
    const r = calculateMonteCarlo({
      ...sim,
      engineInput: {
        ...sim.engineInput,
        socialSecurityEntries: (
          sim.engineInput.socialSecurityEntries ?? []
        ).map((e) => ({ ...e, annualAmount: 50_000 })),
      },
    });
    const bands = r.spendingStabilityBands?.budgetRatio ?? [];
    expect({
      bands: bands.map((b) => b.age),
      breachedYears: bands.filter((b) => (b.breachRate ?? 0) > 0).length,
      p50: bands.map((b) => b.p50),
      vsBudget: r.budgetStabilityRate,
    }).toEqual({
      bands: [65, 66, 67, 68, 69, 70, 71, 72, 73, 74],
      breachedYears: 0,
      p50: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      vsBudget: 1,
    });
  });

  // Invented household: Fixed strategy, Roth 100,000, Retirement budget
  // 40,000, 0% return and inflation, 6 years from 65, Social Security of
  // 50,000 from 65. The budget is 10,000 a month (120,000 a year) from 2028.
  // 2026-27: Social Security covers the budget (ratio 1), and the 10,000 left
  // over each year is saved (120,000 by 2028). 2028 draws 70,000 and spends
  // all 120,000 (ratio 1). 2029 draws the last 50,000 and spends 100,000 of
  // 120,000: 0.8333. In 2030-31 the money is gone and Social Security alone
  // spends 50,000 of 120,000: 0.4167. So every trial breaches 75% from 2030:
  // "vs budget" 0 of 5 = 0%. A year 1 that draws nothing doesn't make the
  // trial stable.
  it("sim/T7 [SIM-11] a first year Social Security covers doesn't make a trial stable when a later year's need goes unmet", () => {
    const sim = flatSimulation(
      { start: 100_000, spend: 40_000, years: 6, inflation: 0 },
      0,
    );
    const r = calculateMonteCarlo({
      ...sim,
      engineInput: {
        ...sim.engineInput,
        socialSecurityEntries: (
          sim.engineInput.socialSecurityEntries ?? []
        ).map((e) => ({ ...e, startAge: 65, annualAmount: 50_000 })),
        budgetOverrides: [{ year: 2028, value: 10_000 }],
      },
    });
    const bands = r.spendingStabilityBands?.budgetRatio ?? [];
    expect({
      p50: bands.map((b) => Math.round(b.p50 * 1e4) / 1e4),
      vsBudget: r.budgetStabilityRate,
    }).toEqual({
      p50: [1, 1, 1, 0.8333, 0.4167, 0.4167],
      vsBudget: 0,
    });
  });

  // Invented household: Constant Percentage, 5% with a 90% floor, Social
  // Security inside the amount. Roth 1,000,000, 3 years from 65, 0%
  // inflation, Social Security 50,000 from 65 (provisional income 25,000,
  // so the tax is 0). One class a year: +100% at 65, -40% at 66, 0% at 67.
  //   2026: amount 5% × 1,000,000 = 50,000; Social Security pays it all,
  //         draw 0; 1,000,000 × 2 = 2,000,000.
  //   2027: amount 100,000, draw 50,000; 1,950,000 × 0.6 = 1,170,000.
  //   2028: amount 58,500 (floor 45,000), draw 8,500.
  // Each year spends its amount, against a budget that stays 40,000: 50,000
  // is 1.25, 100,000 is 2.5 and 58,500 is 1.4625. No year is under 75%:
  // "vs budget" 5 of 5 = 100%.
  it("sim/T8 [SIM-11] a balance-sized strategy's amount is measured against the budget, Social Security included", () => {
    const sim = flatSimulation(
      { start: 1_000_000, spend: 40_000, years: 3, inflation: 0 },
      0,
    );
    const r = calculateMonteCarlo({
      ...sim,
      assetClasses: [
        { id: 1, name: "Up", meanReturn: 1, stdDev: 0 },
        { id: 2, name: "Down", meanReturn: -0.4, stdDev: 0 },
        { id: 3, name: "Flat", meanReturn: 0, stdDev: 0 },
      ],
      glidePath: [
        { age: 65, allocations: { 1: 1 } },
        { age: 66, allocations: { 2: 1 } },
        { age: 67, allocations: { 3: 1 } },
      ],
      engineInput: {
        ...sim.engineInput,
        socialSecurityEntries: (
          sim.engineInput.socialSecurityEntries ?? []
        ).map((e) => ({ ...e, startAge: 65, annualAmount: 50_000 })),
        decumulationDefaults: {
          ...sim.engineInput.decumulationDefaults,
          withdrawalStrategy: "constant_percentage",
          strategyParams: {
            constant_percentage: {
              withdrawalPercent: 0.05,
              floorPercent: 0.9,
              ssInAmount: true,
            },
          },
        },
      },
    });
    const bands = r.spendingStabilityBands?.budgetRatio ?? [];
    expect({
      p50: bands.map((b) => Math.round(b.p50 * 1e4) / 1e4),
      success: r.successRate,
      vsBudget: r.budgetStabilityRate,
    }).toEqual({
      p50: [1.25, 2.5, 1.4625],
      success: 1,
      vsBudget: 1,
    });
  });

  // Invented household: Fixed strategy (it raises), Roth 100,000, Retirement
  // budget 40,000, 0% return and inflation, 3 years from 65. Start-of-year
  // draws: 2026 40,000 (60,000 left), 2027 40,000 (20,000 left), 2028 the
  // last 20,000. 2028's need is 40,000, so 20,000 goes unmet (over the
  // floor) and the plan judge fails every trial: success 0. The year reads
  // what it delivered, 20,000 of a 40,000 budget: medians [1, 1, 0.5] and
  // "vs budget" 0 of 5 = 0%, agreeing with the plan judge.
  it("sim/T9 [SIM-11] a last year whose need goes unmet fails the trial against the budget", () => {
    const r = calculateMonteCarlo(
      flatSimulation(
        { start: 100_000, spend: 40_000, years: 3, inflation: 0 },
        0,
      ),
    );
    const bands = r.spendingStabilityBands?.budgetRatio ?? [];
    expect({
      p50: bands.map((b) => b.p50),
      success: r.successRate,
      vsBudget: r.budgetStabilityRate,
    }).toEqual({
      p50: [1, 1, 0.5],
      success: 0,
      vsBudget: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// The shipped presets (reference-data/simulation-presets.json)
// ---------------------------------------------------------------------------

describe("answer key: the shipped presets", () => {
  const presets = readSimulationPresetsFile();

  describe("sim/SM5 [SIM-06] every class from market history, 1961 to 2026", () => {
    // Ledgr's own calculation from public market history, July 1961 to October 2026 (DESIGN §
    // The Simulation's method and sources): each class's compounded growth above US consumer prices and the deviation of
    // its 12-month return. The yearly average is worked by hand from them:
    // A² = (G² + √(G⁴ + 4G²σ²)) / 2 with G = 1 + median, mean A − 1.
    const HISTORY = [
      {
        id: "sim/SM5-us-stocks [SIM-06] US stocks alone compound at 6.6% above inflation",
        figures: ["US Equities", 0.066, 0.167, 0.078699],
      },
      {
        id: "sim/SM5-intl-stocks [SIM-06] international stocks alone compound at 4.3% above inflation",
        figures: ["International Equities", 0.043, 0.204, 0.062066],
      },
      {
        id: "sim/SM5-us-bonds [SIM-06] US bonds alone compound at 2.4% above inflation",
        figures: ["US Bonds", 0.024, 0.088, 0.027747],
      },
      {
        id: "sim/SM5-intl-bonds [SIM-06] international bonds alone compound at 1.6% above inflation",
        figures: ["International Bonds", 0.016, 0.055, 0.017483],
      },
      {
        id: "sim/SM5-tips [SIM-06] TIPS alone compound at 1.9% above inflation",
        figures: ["TIPS", 0.019, 0.082, 0.022273],
      },
      {
        id: "sim/SM5-cash [SIM-06] cash alone compounds at 0.6% above inflation",
        figures: ["Cash", 0.006, 0.025, 0.00631],
      },
    ] as const;

    for (const { id, figures } of HISTORY)
      it(id, () => {
        const [name, median, volatility, average] = figures;
        const row = presets.asset_class_params.find((c) => c.name === name)!;
        expect([row.mean_return, row.std_dev, row.kind]).toEqual([
          median,
          volatility,
          "compounded",
        ]);
        expect([row.source, row.first_year, row.last_year]).toEqual([
          "Ledgr, from public market history, 1961 to 2026",
          1961,
          2026,
        ]);
        const mean = arithmeticMean(row.mean_return, row.std_dev);
        expect(mean).toBeCloseTo(average, 6);
        const alone = [{ id: 1, meanReturn: mean, stdDev: row.std_dev }];
        expect(portfolioMedianRate(alone, [[1]], { 1: 1 })).toBeCloseTo(
          median,
          12,
        );
      });

    it("sim/SM5 [SIM-18] 60% US stocks and 40% US bonds compound at 5.8917%, worked by hand", () => {
      // Mean .6 × .072916 + .4 × .049945 = .063728. With log correlation −.10 the variance is
      // .36 × .168² + .16 × .064² + 2 × .24 × cov = .101507². The median is
      // 1.063728 / √(1 + .101507²/1.063728²) − 1 = .058917.
      const two = [
        { id: 1, meanReturn: arithmeticMean(0.06, 0.168), stdDev: 0.168 },
        { id: 2, meanReturn: arithmeticMean(0.048, 0.064), stdDev: 0.064 },
      ];
      const correlation = [
        [1, -0.1],
        [-0.1, 1],
      ];
      expect(
        portfolioMedianRate(two, correlation, { 1: 0.6, 2: 0.4 }),
      ).toBeCloseTo(0.058917, 6);
    });
  });

  describe("sim/SM10 [SIM-16] More stocks holds at least Balanced's stock share, and Balanced at least Fewer stocks'", () => {
    // Decision F6 (Q-GROWTH-SPLIT), read from the mix the run takes: each
    // class by linear interpolation between the published rows.
    const classes = presets.asset_class_params.map((c, i) => ({
      id: i + 1,
      name: c.name,
    }));
    const idOf = (name: string) => classes.find((c) => c.name === name)!.id;
    const glidePathOf = (key: SystemGlidePathKey, retireAt: number) =>
      publishedMix(presets.built_in_mixes, key, retireAt).map(
        ({ age, shares }) => ({
          age,
          allocations: Object.fromEntries(
            Object.entries(shares).map(([name, s]) => [idOf(name), s]),
          ),
        }),
      );
    const mixAt = (key: SystemGlidePathKey, retireAt: number) => {
      const glidePath = glidePathOf(key, retireAt);
      return (age: number) => {
        const at = interpolateAllocations(glidePath, age);
        const share = (name: string) => at[idOf(name)] ?? 0;
        return {
          us: share("US Equities"),
          intl: share("International Equities"),
          stocks: share("US Equities") + share("International Equities"),
          usBonds: share("US Bonds"),
          intlBonds: share("International Bonds"),
          tips: share("TIPS"),
          cash: share("Cash"),
        };
      };
    };

    // Vanguard Target Retirement Funds prospectus, January 28, 2026, "targeted
    // asset allocation ... as of September 30, 2025": the funds' own printed
    // weights in percent (US stocks, international stocks, US bonds,
    // international bonds, short-term TIPS). Years to retirement count from
    // 2025 to the fund's year; the Income fund is 7 years past it or more.
    it.each([
      ["2055 fund and later", 30, [54, 36, 7, 3, 0]],
      ["Target Retirement Income", -7, [18, 12, 37.2, 16, 16.8]],
    ])(
      "sim/PM1 [SIM-35] Balanced holds Vanguard's printed weights: %s",
      (_, years, printed) => {
        const at = mixAt("default", 65)(65 - years);
        const held = [at.us, at.intl, at.usBonds, at.intlBonds, at.tips];
        held.forEach((share, i) =>
          // Printed to a tenth of a percent.
          expect(Math.abs(share * 100 - printed[i]!)).toBeLessThan(0.051),
        );
        expect(at.cash).toBe(0);
      },
    );

    // Balanced, retiring at 65: 90% to 40, 50% at 65 and 30% from 72 as
    // printed; 60% at 60 is derived. Between: 50 is halfway from 40 to 60, so
    // 75%; 68 is 3 of 7 years from 65 to 72, so .5 − 3/7 × .2 = .414286.
    // More stocks: 95% to 45, 60% at 65 and 50% from 72 as printed; 73.5% at
    // 55 read off the chart; 60 is halfway from 55 to 65, so 66.75%.
    // Fewer stocks: 100% less the age.
    it.each([
      ["default", 25, 0.9],
      ["default", 40, 0.9],
      ["default", 50, 0.75],
      ["default", 60, 0.6],
      ["default", 65, 0.5],
      ["default", 68, 0.5 - (3 / 7) * 0.2],
      ["default", 72, 0.3],
      ["default", 95, 0.3],
      ["aggressive", 25, 0.95],
      ["aggressive", 45, 0.95],
      ["aggressive", 50, 0.8425],
      ["aggressive", 55, 0.735],
      ["aggressive", 60, 0.6675],
      ["aggressive", 65, 0.6],
      ["aggressive", 72, 0.5],
      ["aggressive", 95, 0.5],
      ["conservative", 30, 0.7],
      ["conservative", 65, 0.35],
      ["conservative", 90, 0.1],
      ["conservative", 100, 0],
      ["conservative", 110, 0],
    ] as const)(
      "sim/PM2 [SIM-35] %s at %d, retiring at 65, holds the published stocks",
      (key, age, stocks) => {
        const at = mixAt(key, 65)(age);
        expect(at.stocks).toBeCloseTo(stocks, 9);
        // Stocks split 60/40 and ordinary bonds 70/30, US first.
        expect(at.us).toBeCloseTo(0.6 * stocks, 9);
        expect(at.usBonds).toBeCloseTo((0.7 / 0.3) * at.intlBonds, 9);
        const all = at.stocks + at.usBonds + at.intlBonds + at.tips + at.cash;
        expect(all).toBeCloseTo(1, 9);
      },
    );

    it("sim/K7 [SIM-18] Balanced at 65: mean 4.82%, volatility 9.60%, not the 13.03% of the classes' own added up", () => {
      // K5's formula on the shipped classes. Weights: stocks 50% split 60/40,
      // TIPS 8%, the other 42% split 70/30: .30, .20, .294, .126, .08.
      // Yearly averages (SM5) .078699, .062066, .027747, .017483, .022273:
      // mean .023610 + .012413 + .008158 + .002203 + .001782 = .048165.
      // Log deviations √ln(1 + s²/(1 + a)²): .153900, .190341, .085468,
      // .054016, .080085. Var = Σ wᵢ²sᵢ² + 2 Σ wᵢwⱼ(1 + aᵢ)(1 + aⱼ) ×
      // (exp(ρσᵢσⱼ) − 1), in millionths:
      //   own: 2,510.0 + 1,664.6 + 669.4 + 48.0 + 43.0 = 4,935.1
      //   US stocks with international stocks (.67) 2,724.9, US bonds (.14)
      //   360.5, international bonds (.11) 75.9, TIPS (.33) 215.7;
      //   international stocks with US bonds (.05) 104.5, international
      //   bonds (.08) 44.8, TIPS (.32) 169.9; US bonds with international
      //   bonds (.68) 243.6, TIPS (.87) 295.2; international bonds with TIPS
      //   (.54) 49.0: 4,284.0
      // .0092191; √ = .09602. Σ w·s = .0501 + .0408 + .025872 + .00693 +
      // .00656 = .1303.
      const stats = blendedReturnStats(
        presets.asset_class_params.map((c) => ({
          id: idOf(c.name),
          name: c.name,
          meanReturn: arithmeticMean(c.mean_return, c.std_dev),
          stdDev: c.std_dev,
        })),
        buildCorrelationMatrix(
          classes,
          presets.asset_class_correlations.map((c) => ({
            classAId: idOf(c.class_a),
            classBId: idOf(c.class_b),
            correlation: c.correlation,
          })),
        ),
        glidePathOf("default", 65),
        65,
      )!;
      expect(Math.abs(stats.expectedReturn - 0.048165)).toBeLessThan(5e-6);
      expect(Math.abs(stats.volatility - 0.09602)).toBeLessThan(1e-5);
    });

    // The Vanguard paths move with the retirement date and Bogle's rule goes
    // by age. Retiring at 55, Balanced is 50% at 55, 30% from 62. The rule
    // holds 42% at 58 where Balanced holds .5 − 3/7 × .2 = 41.43%, so Fewer
    // stocks holds Balanced's from 58 until the rule reaches 30% at 70.
    it("sim/PM3 [SIM-35] retiring at 55, Fewer stocks holds Balanced's stocks from 58 to 69", () => {
      const fewer = mixAt("conservative", 55);
      const balanced = mixAt("default", 55);
      expect(balanced(55).stocks).toBeCloseTo(0.5, 9);
      expect(balanced(62).stocks).toBeCloseTo(0.3, 9);
      expect(fewer(57).stocks).toBeCloseTo(0.43, 9);
      expect(fewer(58).stocks).toBeCloseTo(0.5 - (3 / 7) * 0.2, 9);
      expect(fewer(62).stocks).toBeCloseTo(0.3, 9);
      expect(fewer(69).stocks).toBeCloseTo(0.3, 9);
      expect(fewer(71).stocks).toBeCloseTo(0.29, 9);
      const held = (retireAt: number, from: number) =>
        limitedAges(presets.built_in_mixes, "conservative", retireAt, from);
      expect(held(55, 40)).toEqual({ from: 58, to: 69 });
      expect(held(55, 64)).toEqual({ from: 64, to: 69 });
      expect(held(55, 70)).toBeNull();
      expect(held(62, 40)).toEqual({ from: 69, to: 69 });
      expect(held(65, 40)).toBeNull();
      expect(limitedAges(presets.built_in_mixes, "default", 55, 40)).toBeNull();
    });

    it("sim/SM10:every-age [SIM-05] More stocks > Balanced ≥ Fewer stocks at every age, retiring at any age from 35 to 75", () => {
      for (let retireAt = 35; retireAt <= 75; retireAt++) {
        const more = mixAt("aggressive", retireAt);
        const balanced = mixAt("default", retireAt);
        const fewer = mixAt("conservative", retireAt);
        for (let age = 18; age <= 120; age++) {
          const where = `retiring at ${retireAt}, age ${age}`;
          const middle = balanced(age).stocks;
          // The smallest lead is 5 points.
          expect(more(age).stocks, where).toBeGreaterThan(middle + 0.049);
          expect(fewer(age).stocks, where).toBeLessThanOrEqual(middle + 1e-9);
        }
      }
    });
  });
});

// ---------------------------------------------------------------------------
// The report's worst-case sentence (risk-narrative.ts)
// ---------------------------------------------------------------------------

describe("answer key: the worst 5% sentence", () => {
  // Decision: name a failure age only when 5% or more of trials fail, as a
  // whole age; otherwise the sentence gives the worst 5%'s end balance.
  // Seeded runs of the spec's P2 household (60/40, 3% inflation, 30
  // years, 200 trials, seed 7) at two budgets; each case checks the run's
  // failure share first, so only the rule decides the figure.
  const run = (spend: number) =>
    calculateMonteCarlo({
      ...p2(200, 7),
      engineInput: retiree({
        start: 1_000_000,
        spend,
        years: 30,
        inflation: 0.03,
      }),
    });
  const namedAge = (text: string) => {
    const m = /falls short by age (\d+(?:\.\d+)?)/.exec(text);
    return m ? Number(m[1]) : null;
  };

  describe("sim/F1 [SIM-21] under 5% of trials fail: no age is named", () => {
    // 30,000 a year: 3 of 200 trials (1.5%) run out, under 5%, so the
    // sentence names no age.
    it("sim/F1 [SIM-21] names no age", () => {
      const r = run(30_000);
      expect(r.successRate).toBe(0.985);
      expect(namedAge(buildRiskNarrative(r).worstCaseNarrative)).toBeNull();
    });
  });

  describe("sim/F1:whole [SIM-21] 5% or more fail: the age is whole", () => {
    // 39,000 a year: 14 of 200 trials (7%) run out, so an age is named:
    // 5% of 200 is 10 trials, so the 10th-earliest failure age, floored:
    // 91, not the 5th percentile of the 14 failures alone.
    it("sim/F1:whole [SIM-21] names a whole age", () => {
      const r = run(39_000);
      expect(r.successRate).toBe(0.93);
      const age = namedAge(buildRiskNarrative(r).worstCaseNarrative);
      expect(age).toBe(91);
    });
  });
});
