import { describe, it, expect } from "vitest";
import {
  autoMaxView,
  limitUsed,
  type AutoMaxInput,
} from "@/lib/pure/contributions/auto-max";

describe("limitUsed", () => {
  const row = {
    annualAmount: 2_000,
    employerMatchAnnual: 1_000,
    siblingAnnualTotal: 1_500,
  };
  it("counts an HSA's employer money, as its limit does", () => {
    expect(limitUsed("hsa", row)).toBe(4_500);
  });
  it("leaves a 401k's match out of its employee limit", () => {
    expect(limitUsed("401k", row)).toBe(3_500);
  });
});

/** An invented 401k at 10% of $100,000: the cap pass leaves it 16.5% (its maxValue), another
 *  401k putting in $5,000. */
const base: AutoMaxInput = {
  row: {
    accountType: "401k",
    contributionMethod: "percent_of_salary",
    contributionValue: "10",
    maxValue: 16.5,
    yearUnit: 1_000,
    othersInGroup: 5_000,
    cap: {
      group: "401k",
      annual: 10_000,
      cappedAnnual: 10_000,
      moneyIn: 0,
      overBy: 0,
      limit: 21_500,
      maxEmployee: 16_500,
      othersShare: 0,
      reason: null,
    },
  },
};
/** `moneyIn`: this year's money already in, beside what the value still brings. */
const withRow = (
  over: Partial<AutoMaxInput["row"]>,
  moneyIn = 0,
): AutoMaxInput => {
  const row = { ...base.row, ...over };
  const toCome = Number(row.contributionValue) * (row.yearUnit ?? 0);
  return {
    row: { ...row, cap: { ...row.cap!, annual: moneyIn + toCome, moneyIn } },
  };
};

describe("autoMaxView", () => {
  it("sizes a percent of salary in whole percents, rounded down", () => {
    expect(autoMaxView(base).target).toEqual({
      method: "percent_of_salary",
      current: 10,
      currentThisYear: 10_000,
      target: 16,
      targetThisYear: 16_000,
      underLimitThisYear: 500,
      wouldChange: true,
    });
  });

  it("limits/L3 [LIM-29] 31% of $78,000 leaves $320 under $24,500 of room", () => {
    // Room 24,500 ÷ 780 a percent = 31.41%; whole percents round down to
    // 31% = 24,180, so 24,500 − 24,180 = 320 is left under the limit.
    const view = autoMaxView(
      withRow({ maxValue: 24_500 / 780, yearUnit: 780 }),
    );
    expect(view.target).toMatchObject({
      target: 31,
      targetThisYear: 24_180,
      underLimitThisYear: 320,
    });
  });

  it("shows this year's money from the pass's unit, not a whole year of pay", () => {
    // The 10% now puts in 10 units of $600 this year; the 7% target, $4,200.
    const view = autoMaxView(withRow({ maxValue: 7.5, yearUnit: 600 }));
    expect(view.target?.currentThisYear).toBe(6_000);
    expect(view.target?.targetThisYear).toBe(4_200);
    expect(view.currentThisYear).toBe(6_000);
  });

  it("limits/ROOM-C2 counts the money in: 5% since January, 100% from November 1 puts in $20,250", () => {
    // $120,000 twice a month: $5,250 is in, and three checks of $5,000 are left, $150 a percent.
    // All of them bring $15,000, so $24,500 − $20,250 = $4,250 stays under the limit.
    const row = { contributionValue: "5", maxValue: 100, yearUnit: 150 };
    const view = autoMaxView(withRow(row, 5_250));
    expect(view.target).toMatchObject({
      currentThisYear: 6_000,
      target: 100,
      targetThisYear: 20_250,
    });
    expect(view.currentThisYear).toBe(6_000);
  });

  it("sizes a per-paycheck amount to the cent, rounded down", () => {
    const view = autoMaxView(
      withRow({
        contributionMethod: "fixed_per_period",
        contributionValue: "692.3",
        maxValue: 692.309,
        yearUnit: 26,
      }),
    );
    expect(view.target).toEqual({
      method: "fixed_per_period",
      current: 692.3,
      currentThisYear: 692.3 * 26,
      target: 692.3,
      targetThisYear: 692.3 * 26,
      // 0.009 of a check under the limit, × 26 checks.
      underLimitThisYear: 0.23,
      wouldChange: false,
    });
    expect(view.currentThisYear).toBe(692.3 * 26);
  });

  it("sizes a monthly amount and an annual one", () => {
    const monthly = autoMaxView(
      withRow({
        contributionMethod: "fixed_monthly",
        contributionValue: "1000",
        maxValue: 1_500,
        yearUnit: 12,
      }),
    );
    expect(monthly.target?.target).toBe(1_500);
    expect(monthly.target?.targetThisYear).toBe(18_000);
    expect(monthly.currentThisYear).toBe(12_000);
    const annual = autoMaxView(
      withRow({
        contributionMethod: "fixed_annual",
        contributionValue: "18000",
        maxValue: 18_000,
        yearUnit: 1,
      }),
    );
    expect(annual.target?.target).toBe(18_000);
    expect(annual.target?.wouldChange).toBe(false);
  });

  it("has no target and no money this year without the cap pass's unit", () => {
    const view = autoMaxView(withRow({ yearUnit: undefined }));
    expect(view.target).toBeNull();
    expect(view.currentThisYear).toBeUndefined();
  });

  it("says when the other money on the limit fills it", () => {
    const full = autoMaxView(withRow({ maxValue: 0.4 }));
    expect(full.target).toBeNull();
    expect(full.limitUsedByOthers).toBe(true);
    expect(autoMaxView(base).limitUsedByOthers).toBe(false);
  });

  it("no room and no other money (no pay for an IRA): no target and no note", () => {
    const none = autoMaxView(withRow({ maxValue: 0, othersInGroup: 0 }));
    expect(none.target).toBeNull();
    expect(none.limitUsedByOthers).toBe(false);
  });

  it("has no target and no note without a bound", () => {
    const none = autoMaxView(withRow({ maxValue: undefined }));
    expect(none.target).toBeNull();
    expect(none.limitUsedByOthers).toBe(false);
  });
});
