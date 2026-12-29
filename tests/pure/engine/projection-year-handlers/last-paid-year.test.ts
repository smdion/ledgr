/** Each earner's last paid year, and the growth a pay-following row carries from it. The whole
 *  projection's figures are the engine/F11 cases in answer-key-portfolio-rows.test.ts. */
import { describe, expect, it } from "vitest";
import { rowLimitGrowth } from "@/lib/pure/engine/contribution-projection";
import {
  carriedPayGrowth,
  recordPaidYear,
} from "@/lib/pure/engine/projection-year-handlers/last-paid-year";
import type { LastPaidYear } from "@/lib/pure/engine/projection-year-handlers/types";
import { household } from "../../fixtures/two-person-household";

const ctx = {
  input: household([], {
    currentSalary: 100_000,
    salaryByPerson: { 1: 60_000, 2: 40_000 },
    limitGrowthRate: 0.02,
  }),
  hasPerPersonSalary: true,
};
const paidYear = (year: number, ann: number, bo: number) => ({
  year,
  isAccumulation: true,
  workShare: 0,
  effectiveSalary: ann + bo,
  effectiveSalaryByPerson: new Map([
    [1, ann],
    [2, bo],
  ]),
  jobsPay: {
    total: 100_000,
    byPerson: new Map([
      [1, 60_000],
      [2, 40_000],
    ]),
    otherByPerson: new Map<number, number>(),
  },
});
const none = () => ({ lastPaidYears: new Map<number | null, LastPaidYear>() });

describe("recordPaidYear", () => {
  it("keeps each person's own last year with pay, and the household's", () => {
    const state = none();
    recordPaidYear(state, paidYear(2026, 60_000, 40_000));
    recordPaidYear(state, paidYear(2027, 0, 50_000));
    expect(state.lastPaidYears).toEqual(
      new Map([
        [1, { year: 2026, growth: 1 }],
        [2, { year: 2027, growth: 1.25 }],
        [null, { year: 2027, growth: 0.5 }],
      ]),
    );
  });

  it("a retirement year counts only for an earner with work months in it", () => {
    const state = none();
    recordPaidYear(state, {
      ...paidYear(2028, 66_000, 50_000),
      isAccumulation: false,
      workShare: 0.5,
      workMonths: { 2: 6 },
    });
    expect([...state.lastPaidYears.keys()]).toEqual([2, null]);
  });

  it("a retirement year with no work months records nothing", () => {
    const state = none();
    recordPaidYear(state, {
      ...paidYear(2028, 66_000, 50_000),
      isAccumulation: false,
    });
    expect(state.lastPaidYears.size).toBe(0);
  });

  // Two jobs of the year at 120,000 before raises, paid 132,000: the growth is the raises' 1.1,
  // whatever the household earned in another year.
  it("the growth is over the same year's jobs, at their pay before raises", () => {
    const state = none();
    recordPaidYear(state, {
      ...paidYear(2030, 132_000, 0),
      jobsPay: {
        total: 120_000,
        byPerson: new Map([[1, 120_000]]),
        otherByPerson: new Map<number, number>(),
      },
    });
    expect(state.lastPaidYears.get(1)?.growth).toBeCloseTo(1.1, 10);
  });
});

describe("carriedPayGrowth", () => {
  const row = { personId: 1, category: "brokerage" as const };
  const in2028 = rowLimitGrowth(ctx.input, 2028);

  // Pay up 10% by 2027, then one year at 2%: 1.1 × 1.02 = 1.122.
  it("is the pay growth to the last paid year, then the limit growth since", () => {
    const state = none();
    recordPaidYear(state, paidYear(2027, 66_000, 40_000));
    expect(carriedPayGrowth(ctx, state, row, in2028)).toBeCloseTo(1.122, 10);
  });

  // No paid year: two years at 2% from the base, 1.02² = 1.0404.
  it("with no paid year in the plan, is the limit growth from the base", () => {
    expect(carriedPayGrowth(ctx, none(), row, in2028)).toBeCloseTo(1.0404, 10);
  });
});
