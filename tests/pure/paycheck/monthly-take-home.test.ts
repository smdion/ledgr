/** Monthly take-home on the Salary Profile's two settings: paychecks a month, and where the extra
 *  paychecks go. Made-up households, worked by hand. */
import { describe, it, expect } from "vitest";
import {
  netMonthlyTakeHome,
  takeHomeInMonth,
} from "@/lib/pure/paycheck/monthly-take-home";

type Pay = {
  netPay?: number;
  periodsPerYear?: number;
  budgetPerMonth?: number;
  payPeriod?: string;
  anchorPayDate?: string | null;
  extraPaycheckRouting?: object | null;
  endDate?: string;
};

// Paid Jan 2, 2026 and every 14 days: three checks in January, two in February.
const person = (over: Pay) => ({
  paycheck: {
    netPay: over.netPay ?? 3000,
    periodsPerYear: over.periodsPerYear ?? 26,
  },
  budgetPerMonth: over.budgetPerMonth ?? 2,
  job: {
    startDate: "2020-01-01",
    endDate: over.endDate ?? null,
    payPeriod: over.payPeriod ?? "biweekly",
    firstCheckEarlyYear: null,
    anchorPayDate:
      over.anchorPayDate === undefined ? "2026-01-02" : over.anchorPayDate,
    extraPaycheckRouting: over.extraPaycheckRouting ?? null,
  },
});
const noJob = { job: null, paycheck: null };
const toSavings = { rules: [{}], baseNetPayPerCheck: 3000, baseYear: 2026 };
const THREE = "2026-01-01";
const TWO = "2026-02-01";

describe("netMonthlyTakeHome", () => {
  const cases: [string, Pay, number][] = [
    ["every two weeks, the default", {}, 6000],
    ["every two weeks, 2.5 checks a month", { budgetPerMonth: 2.5 }, 7500],
    ["twice a month", { periodsPerYear: 24, payPeriod: "semimonthly" }, 6000],
    [
      "monthly",
      { periodsPerYear: 12, budgetPerMonth: 1, payPeriod: "monthly" },
      3000,
    ],
    [
      "weekly",
      { periodsPerYear: 52, budgetPerMonth: 4, payPeriod: "weekly" },
      12000,
    ],
  ];
  it.each(cases)("%s", (_, pay, expected) => {
    expect(netMonthlyTakeHome({ people: [person(pay)] })).toBe(expected);
  });

  it("adds two people on their own schedules", () => {
    const sam = person({
      netPay: 2000,
      periodsPerYear: 12,
      budgetPerMonth: 1,
      payPeriod: "monthly",
    });
    expect(netMonthlyTakeHome({ people: [person({}), sam] })).toBe(8000);
  });

  it("leaves out a person with no job, and is absent when nobody has a paycheck", () => {
    expect(netMonthlyTakeHome({ people: [person({}), noJob] })).toBe(6000);
    expect(netMonthlyTakeHome({ people: [noJob] })).toBeNull();
  });
});

describe("takeHomeInMonth", () => {
  const inMonth = (pay: Pay, month: string) =>
    takeHomeInMonth([person(pay)], month);

  it("counts a kept third check in the month it lands, and in no other", () => {
    expect(inMonth({}, THREE)).toEqual({ income: 9000, extra: 3000 });
    expect(inMonth({}, TWO)).toEqual({ income: 6000, extra: 0 });
  });

  it("counts no extra check that goes to savings", () => {
    const pay = { extraPaycheckRouting: toSavings };
    expect(inMonth(pay, THREE)).toEqual({ income: 6000, extra: 0 });
  });

  it("with the routing switched off, counts three checks at today's net pay", () => {
    const off = { ...toSavings, enabled: false, baseNetPayPerCheck: 2900 };
    expect(inMonth({ extraPaycheckRouting: off }, THREE).income).toBe(9000);
    // The schedule saved with the routing pays three checks in May, not January.
    const saved = {
      ...off,
      payPeriod: "biweekly",
      anchorPayDate: "2026-05-01",
    };
    const pay = { extraPaycheckRouting: saved };
    expect(inMonth(pay, "2026-05-01").extra).toBe(3000);
  });

  it("never counts more than the month's three checks", () => {
    expect(inMonth({ budgetPerMonth: 2.5 }, THREE).income).toBe(9000);
    expect(inMonth({ budgetPerMonth: 3 }, THREE).income).toBe(9000);
  });

  it("finds no extra check without a payday to count from or a two-week schedule", () => {
    expect(inMonth({ anchorPayDate: null }, THREE).extra).toBe(0);
    expect(inMonth({ payPeriod: "monthly" }, THREE).extra).toBe(0);
  });

  it("counts no third check paid after the job's last day", () => {
    // January's checks: Jan 2, 16 and 30.
    expect(inMonth({ endDate: "2026-01-20" }, THREE).extra).toBe(0);
    expect(inMonth({ endDate: "2026-01-30" }, THREE).extra).toBe(3000);
  });

  it("is absent, never $0, when nobody has a paycheck", () => {
    expect(takeHomeInMonth([noJob], THREE)).toEqual({ income: null, extra: 0 });
  });
});
