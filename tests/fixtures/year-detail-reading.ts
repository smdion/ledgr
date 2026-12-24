/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine years and a Simulation run without every unrelated field */
/** A plan for the year reading: two working years with $100,000 of Retirement money and $50,000
 *  of Portfolio money, at 3% inflation, and a cached Simulation run with a band for 2031. */
import {
  yearDetailReadingOf,
  type YearDetailPeek,
} from "@/lib/pure/retirement/year-detail-reading";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import type { MonteCarloPercentileBand } from "@/lib/pure/simulation/monte-carlo.types";
import { withSliceTotals } from "./year-slices";

export const ASKED_YEAR = 2031;
export const RETIREMENT_MONEY = 100_000;

const account = (
  name: string,
  parentCategory: "Retirement" | "Portfolio",
  balance: number,
) => ({
  name,
  category: parentCategory === "Retirement" ? "401k" : "brokerage",
  taxType: parentCategory === "Retirement" ? "preTax" : "afterTax",
  parentCategory,
  balance,
  contribution: 0,
  employerMatch: 0,
  growth: 0,
});

const yearOf = (year: number) =>
  withSliceTotals({
    year,
    age: 45,
    phase: "accumulation",
    annualizedReturnRate: 0.06,
    individualAccountBalances: [
      account("Workplace 401k", "Retirement", RETIREMENT_MONEY),
      account("Taxable brokerage", "Portfolio", 50_000),
    ],
    allAccountsBalance: RETIREMENT_MONEY + 50_000,
    slots: [],
    totalEmployee: 0,
    totalEmployer: 0,
  } as never) as unknown as EngineYearProjection;

const bandOf = (p50: number): MonteCarloPercentileBand => ({
  year: ASKED_YEAR,
  age: 46,
  p5: p50 - 30_000,
  p10: p50 - 20_000,
  p25: p50 - 10_000,
  p50,
  p75: p50 + 10_000,
  p90: p50 + 20_000,
  p95: p50 + 30_000,
  mean: p50,
  exampleRuns: { low: p50 - 15_000, middle: p50 + 1_000, high: p50 + 15_000 },
  assumptions: {
    expectedReturn: 0.06,
    volatility: 0.12,
    drawnReturn: { p25: 0.01, p50: 0.065, p75: 0.12 },
    lostMoneyShare: 0.23,
  },
});

/** A cached run: nominal median $110,000, today's $106,000. */
export const RUN = {
  percentileBands: [bandOf(110_000)],
  today: { percentileBands: [bandOf(106_000)] },
} as unknown as NonNullable<YearDetailPeek["result"]>;

export const BASELINE = {
  result: { projectionByYear: [yearOf(2030), yearOf(ASKED_YEAR)] },
  settings: {
    annualInflation: "0.03",
    planStart: { year: 2030, yearShareLeft: 1 },
    spendingRaise: null,
    salaryAnnualIncrease: "0.03",
    withdrawalStrategy: "fixed",
  },
  perPersonSettings: [
    { name: "Alex", birthYear: 1985 },
    { name: "Sam", birthYear: 1989 },
  ],
};

/** The reading for `year`, with the run cached or not. */
export const yearDetailReadingFor = (
  year: number,
  run: YearDetailPeek["result"],
) =>
  yearDetailReadingOf(
    BASELINE,
    { result: run, computedAt: run ? "2026-12-12T10:00:00.000Z" : null },
    year,
  );
