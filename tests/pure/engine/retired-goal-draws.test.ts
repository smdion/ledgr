/**
 * A retirement year with no savings goal: `retiredGoalDraws` draws nothing, adds nothing to the
 * row, and records the year's whole tax year as priced. The goals themselves are answer-keyed
 * through the engine (engine/GL3–GL10, answer-key-goal-draws.test.ts).
 */
import { describe, expect, it } from "vitest";
import { retiredGoalDraws } from "@/lib/pure/engine/projection-year-handlers/retired-goal-draws";
import type { YearIncome } from "@/lib/pure/tax/year-income";

const income: YearIncome = {
  traditionalDraws: 60_000,
  rothConversions: 0,
  rothTaxableGrowth: 0,
  wages: 0,
  realizedGains: 0,
  socialSecurity: { gross: 0, taxable: 0 },
};

/** 2027, MFJ, no goal, with the plan's part of the year at `planShare`. */
function run(planShare: number) {
  const taxYears = new Map<number, YearIncome>();
  const ctx = {
    input: { filingStatus: "MFJ" },
    brokerageGoalsByYear: new Map(),
  } as never;
  const thisYear = { year: 2027, setup: { workShare: 0, planShare } } as never;
  const flow = {
    route: { routeWarnings: [] },
    rmd: { rmdAdded: 0, totalTraditionalWithdrawal: 60_000 },
    priced: { cost: { pay: { wages: 0, portfolioRmd: 0 } } },
    need: { oneTime: null },
    repriced: { income, saleGains: 0 },
  } as never;
  const drawn = retiredGoalDraws(ctx, { taxYears } as never, thisYear, flow);
  return { drawn, taxYears };
}

describe("retiredGoalDraws: a year with no goal", () => {
  it("adds nothing to the row and records the year as priced", () => {
    const { drawn, taxYears } = run(1);
    expect(drawn.onRow).toEqual({});
    expect(drawn.income).toEqual(income);
    expect(taxYears.get(2027)).toEqual(income);
    expect(drawn.taxYear).toEqual({
      year: 2027,
      magi: 60_000,
      rothConversion: 0,
      worked: false,
    });
  });

  it("a year 0 with no months left records no whole tax year", () => {
    const { drawn, taxYears } = run(0);
    expect(drawn.onRow).toEqual({});
    expect(taxYears.size).toBe(0);
    expect(drawn.taxYear.magi).toBe(60_000);
  });
});
