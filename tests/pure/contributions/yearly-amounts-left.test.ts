/** What a once-a-year amount still brings, read off its account. Invented figures, worked by hand. */
import { describe, expect, it } from "vitest";
import {
  yearlyAmountsLeft,
  yearPlansByAccount,
  type YearPlan,
} from "@/lib/pure/contributions/yearly-amounts-left";
import { payCalendarDayOf } from "@/lib/utils/date";

const money = (contributions: number, employerMatch = 0) => ({
  contributions,
  employerMatch,
});
const once = (contribId: number, amount: number, match = 0): YearPlan => ({
  contribId,
  onceAYear: true,
  remaining: money(0),
  planned: money(amount, match),
  scheduled: money(0),
});

describe("yearlyAmountsLeft", () => {
  const leftOn = (
    day: string,
    plans: YearPlan[],
    soFar: ReturnType<typeof money>,
    isRecorded = true,
  ) => [...yearlyAmountsLeft(plans, soFar, { day, isRecorded })];
  const DAY = "2026-03-20";

  it("is what isn't in yet, never below $0", () => {
    const ira = [once(1, 1_500)];
    expect(leftOn(DAY, ira, money(271.23))).toEqual([
      [1, money(1_500 - 271.23)],
    ]);
    expect(leftOn(DAY, ira, money(2_000))).toEqual([[1, money(0)]]);
    expect(leftOn(DAY, ira, money(-100))).toEqual([[1, money(1_500)]]);
  });

  it("is nothing on the year's last day, unless no money is recorded", () => {
    const ira = [once(1, 6_000)];
    expect(leftOn("2026-12-31", ira, money(0), false)).toEqual([
      [1, money(6_000)],
    ]);
    expect(leftOn("2026-12-30", ira, money(5_000))).toEqual([
      [1, money(1_000)],
    ]);
    expect(leftOn("2026-12-31", ira, money(5_000))).toEqual([[1, money(0)]]);
  });

  it("reads a lump beside $500 a month the same before and after it is paid in", () => {
    // Three months are in, $1,500; nine are to come, $4,500. The year is $11,000 either way.
    const monthly: YearPlan = {
      contribId: 2,
      onceAYear: false,
      remaining: money(9 / 12, 9 / 12),
      planned: money(6_000),
      scheduled: money(4_500),
    };
    const plans = [once(1, 5_000), monthly];
    expect(leftOn(DAY, plans, money(1_500))).toEqual([[1, money(5_000)]]);
    expect(leftOn(DAY, plans, money(6_500))).toEqual([[1, money(0)]]);
  });

  it("keeps the employer's part apart, and shares what's left by size", () => {
    const plans = [once(1, 4_000, 1_000), once(2, 1_000)];
    expect(leftOn(DAY, plans, money(2_500))).toEqual([
      [1, money(2_000, 1_000)],
      [2, money(500)],
    ]);
  });
});

describe("yearPlansByAccount", () => {
  const row = {
    id: 1,
    isActive: true,
    performanceAccountId: 7,
    contributionMethod: "fixed_monthly" as const,
    jobId: null as number | null,
    personId: 1,
    ownership: "individual" as const,
    employerMatchType: null,
    accountType: "brokerage" as const,
    isPayrollDeducted: false,
  };
  const noBonus = { bonus: 0, matchOnBonus: 0 };
  const yearMoney = new Map([
    [1, { employee: 6_000, match: 1_200, ...noBonus }],
  ]);
  const asOf = payCalendarDayOf("2026-03-20");

  it("has a December bonus still to come in full, beside half the paychecks", () => {
    // 26 checks from Jan 9: 13 by Jun 26. Half of $6,000, and the $1,000 bonus.
    const job = {
      id: 5,
      personId: 1,
      payPeriod: "biweekly" as const,
      anchorPayDate: "2026-01-09",
      startDate: "2020-01-03",
      endDate: null,
      isSpeculative: false,
      firstCheckEarlyYear: null,
      bonusMonth: 12,
      bonusDayOfMonth: 15,
    };
    const paid = { ...row, jobId: 5, accountType: "401k" as const };
    const money401k = { employee: 7_000, bonus: 1_000, match: 0 };
    const plans = yearPlansByAccount(
      [{ ...paid, contributionMethod: "percent_of_salary" as const }],
      [job],
      new Map([[1, { ...money401k, matchOnBonus: 0 }]]),
      payCalendarDayOf("2026-06-26"),
    );
    expect(plans.get(7)![0]!.scheduled.contributions).toBeCloseTo(4_000, 2);
  });

  it("counts a monthly amount's nine months to come", () => {
    const plans = yearPlansByAccount([row], [], yearMoney, asOf);
    expect(plans.get(7)).toEqual([
      {
        contribId: 1,
        onceAYear: false,
        remaining: money(9 / 12, 9 / 12),
        planned: money(6_000, 1_200),
        scheduled: money(4_500, 900),
      },
    ]);
  });

  it("spreads a flat yearly employer amount over the year's 27 paydays", () => {
    // Paydays every other Thursday from Jan 1 to Dec 31, 2026: 5 of 27 paid by Mar 7. A per-check
    // amount's year is kept on 26 checks, so 22/26 of it is to come; 22/27 of the flat $950.
    const job = {
      id: 5,
      personId: 1,
      payPeriod: "biweekly" as const,
      anchorPayDate: "2026-01-01",
      startDate: "2020-01-02",
      endDate: null,
      isSpeculative: false,
      firstCheckEarlyYear: null,
      bonusMonth: null,
      bonusDayOfMonth: null,
    };
    const perCheck = {
      ...row,
      jobId: 5,
      contributionMethod: "fixed_per_period" as const,
      employerMatchType: "fixed_annual" as const,
    };
    const [plan] = yearPlansByAccount(
      [perCheck],
      [job],
      new Map([[1, { employee: 7_776, match: 950, ...noBonus }]]),
      payCalendarDayOf("2026-03-07"),
    ).get(7)!;
    expect(plan!.remaining.contributions).toBeCloseTo(22 / 26, 10);
    expect(plan!.remaining.employerMatch).toBeCloseTo(22 / 27, 10);
    // 288 x 22, and 950 x 22/27.
    expect(plan!.scheduled.contributions).toBeCloseTo(6_336, 2);
    expect(plan!.scheduled.employerMatch).toBeCloseTo(774.07, 2);
  });

  it("has none for a row that is off, untracked, or whose job isn't held", () => {
    const rows = [
      { ...row, isActive: false },
      { ...row, performanceAccountId: null },
      { ...row, jobId: 99 },
    ];
    expect(yearPlansByAccount(rows, [], yearMoney, asOf).size).toBe(0);
  });
});
