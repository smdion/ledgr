/** One Projection year's reading: the Simulation's median and selected band, the fixed-return
 *  plan's balance, the rate table (plan rate beside the Simulation's median draw), the share of
 *  runs that lost money, and the year's flows and warnings, each only when it applies. */
import { describe, expect, it } from "vitest";
import { yearReadingsOf } from "@/lib/pure/retirement/year-reading";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import { planYear } from "@/lib/utils/plan-year";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import type { MonteCarloPercentileBand } from "@/lib/pure/simulation/monte-carlo.types";

const settings = {
  annualInflation: "0.035",
  spendingRaise: "0.02",
  salaryAnnualIncrease: "0.03",
  withdrawalStrategy: "fixed",
};
const range = (p25: number, p50: number, p75: number) => ({ p25, p50, p75 });
const band = {
  year: 2040,
  age: 60,
  p5: 50,
  p10: 60,
  p25: 80,
  p50: 100,
  p75: 130,
  p90: 160,
  p95: 190,
  mean: 105,
  exampleRuns: { low: 58, middle: 97, high: 171 },
  assumptions: {
    expectedReturn: 0.06,
    volatility: 0.12,
    drawnReturn: range(0.01, 0.065, 0.12),
    lostMoneyShare: 0.23,
    inflation: {
      stdDev: 0.01,
      priceLevel: range(1.5, 1.6, 1.7),
      rate: range(0.028, 0.034, 0.041),
      raise: range(0.008, 0.014, 0.021),
    },
  },
} satisfies MonteCarloPercentileBand;

// The row total the projection table shows: 2,000 (1,000 in the caller's dollars).
const balanceByTaxType = { preTax: 900, taxFree: 500, hsa: 100, afterTax: 500 };
const working = {
  year: 2040,
  phase: "accumulation",
  annualizedReturnRate: 0.06,
  balanceByTaxType,
} as EngineYearProjection;
const retiredRow = (changes: Record<string, unknown> = {}) =>
  ({
    year: 2050,
    phase: "decumulation",
    annualizedReturnRate: 0.05,
    balanceByTaxType,
    totalWithdrawal: 40_000,
    ssIncome: 0,
    rmdAmount: 0,
    rmdShortfallAmount: 0,
    qcdAmount: 0,
    unmetNeedMaterial: false,
    strategyAction: null,
    ...changes,
  }) as EngineYearProjection;

const readingsOf = (
  years: EngineYearProjection[],
  changes: {
    spendingRaise?: string | null;
    withdrawalStrategy?: string;
  } = {},
  perPersonSettings?: { name: string; salaryAnnualIncrease: string }[],
) =>
  yearReadingsOf({
    settings: { ...settings, ...changes },
    perPersonSettings,
    planYearOf: (year) => planYear(year, [{ name: "Alex", birthYear: 1980 }]),
    years,
  });
const view = (b?: MonteCarloPercentileBand) => ({
  band: b,
  range: "p10-p90" as const,
  deflate: (value: number) => value / 2,
});

describe("yearReadingsOf", () => {
  it("a working year: plan rates beside the Simulation's medians, the selected band, the share that lost money, the example runs", () => {
    const r = readingsOf([working])(working, view(band));
    expect(r.ages).toEqual([{ person: "Alex", age: 60 }]);
    expect(r.fixedReturnPlan).toBe(1_000);
    expect(r.simulated).toEqual({
      median: 100,
      band: { range: "p10-p90", low: 60, high: 160 },
      lostMoneyShare: 0.23,
      exampleRuns: { low: 58, middle: 97, high: 171 },
    });
    expect(r.rates).toEqual([
      { key: "return", yourRate: 0.06, simMedian: 0.065 },
      { key: "inflation", yourRate: 0.035, simMedian: 0.034 },
      { key: "salaryRaise", yourRate: 0.03, simMedian: null },
    ]);
    expect(r.flows).toBeNull();
    expect(r.gap).toBeNull();
  });

  it("before a run: no Simulation figures and no medians", () => {
    const r = readingsOf([working])(working, view());
    expect(r.simulated).toBeNull();
    expect(r.rates.every((rate) => rate.simMedian === null)).toBe(true);
  });

  it("salary raises that differ by person are each person's", () => {
    const r = readingsOf([working], {}, [
      { name: "Alex", salaryAnnualIncrease: "0.03" },
      { name: "Sam", salaryAnnualIncrease: "0.02" },
    ])(working, view());
    expect(r.rates[2]).toEqual({
      key: "salaryRaise",
      yourRate: null,
      perPerson: [
        { name: "Alex", rate: 0.03 },
        { name: "Sam", rate: 0.02 },
      ],
      simMedian: null,
    });
  });

  it("a retirement year on a raise strategy shows the spending raise and its median draw", () => {
    const row = retiredRow();
    const r = readingsOf([row])(row, view(band));
    expect(r.rates[2]).toEqual({
      key: "spendingRaise",
      yourRate: 0.02,
      simMedian: 0.014,
    });
    // Following inflation, the raise is the inflation draw: no median of its own.
    const follows = readingsOf([row], { spendingRaise: null });
    expect(follows(row, view(band)).rates[2]).toEqual({
      key: "spendingRaise",
      yourRate: null,
      simMedian: null,
    });
    // A balance-sized strategy still shows the raise (it grows the Retirement budget), but no
    // median: its trials draw no spending raise.
    const noRaise = readingsOf([row], {
      withdrawalStrategy: "constant_percentage",
    });
    expect(noRaise(row, view(band)).rates[2]).toEqual({
      key: "spendingRaise",
      yourRate: 0.02,
      simMedian: null,
    });
  });

  it("flows are in the caller's dollars and mark the first Social Security and RMD years", () => {
    const first = retiredRow({ year: 2050, ssIncome: 20_000 });
    const second = retiredRow({
      year: 2051,
      ssIncome: 20_000,
      rmdAmount: 8_000,
      rmdShortfallAmount: 2_000,
    });
    const readingOf = readingsOf([first, second]);
    expect(readingOf(first, view()).flows).toMatchObject({
      withdrawal: 20_000,
      socialSecurity: 10_000,
      socialSecurityStarts: true,
      rmdStarts: false,
    });
    expect(readingOf(second, view()).flows).toMatchObject({
      socialSecurityStarts: false,
      rmd: 4_000,
      rmdStarts: true,
      rmdShortfall: 1_000,
    });
  });

  it("an unmet need shows only when material, with its parts", () => {
    const row = retiredRow({
      unmetNeedMaterial: true,
      unmetNeed: 6_000,
      nonRetirementShortfall: 2_000,
      penaltyAvoidedShortfall: 0,
    });
    expect(readingsOf([row])(row, view()).flows?.unmetNeed).toEqual({
      amount: 3_000,
      nonRetirement: 1_000,
      penaltyAvoided: 0,
    });
    const minor = retiredRow({ unmetNeed: 50 });
    expect(readingsOf([minor])(minor, view()).flows?.unmetNeed).toBeNull();
  });

  it("a paycheck-gone year shows what came in and went out", () => {
    const row = {
      ...working,
      totalEmployee: 3_000,
      totalEmployer: 1_000,
      gapDraw: { pay: 10_000, ssIncome: 0, withdrawal: 6_000, spendingCut: 0 },
    } as EngineYearProjection;
    expect(readingsOf([row])(row, view()).gap).toEqual({
      payIn: 5_000,
      fromAccounts: 3_000,
      saved: 2_000,
      spendingCut: 0,
    });
    // Pay covered the year: nothing drawn, nothing cut, no block.
    const covered = {
      ...row,
      gapDraw: { pay: 10_000, ssIncome: 0, withdrawal: 0, spendingCut: 0 },
    } as EngineYearProjection;
    expect(readingsOf([covered])(covered, view()).gap).toBeNull();
  });

  it("the fixed-return plan is the table's row total, also on a plan with no entered account", () => {
    // No entered account: no account rows or per-account balances, only tax buckets.
    const noAccount = {
      ...working,
      individualAccountBalances: [],
    } as EngineYearProjection;
    const readingOf = readingsOf([noAccount]);
    expect(readingOf(noAccount, view()).fixedReturnPlan).toBe(1_000);
    expect(rowTotal(noAccount)).toBe(2_000);
    // A person-filtered view reads that person's balance, as the table does.
    expect(
      readingOf(noAccount, { ...view(), personBalance: 800 }).fixedReturnPlan,
    ).toBe(400);
  });
});
