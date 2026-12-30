import { describe, it, expect } from "vitest";
import {
  extraPaycheckSavingsForYear,
  extraPaycheckSplits,
} from "@/lib/pure/paycheck/extra-paycheck-savings";

const toFund = (goalId: number) => [{ goalId, pct: 100 }];

// 2027's biweekly paydays from Fri 1 Jan 2027: January, July and December have three.
const routed = (baseNetPayPerCheck?: number) => ({
  employerName: "Example Works",
  startDate: "2020-01-01",
  endDate: null as string | null,
  payPeriod: "biweekly",
  anchorPayDate: "2027-01-01",
  firstCheckEarlyYear: null,
  extraPaycheckRouting: {
    rules: [{ from: "2027-01", to: null as string | null, splits: toFund(1) }],
    ...(baseNetPayPerCheck === undefined ? {} : { baseNetPayPerCheck }),
  },
});

describe("extraPaycheckSplits: where a month's extra paycheck goes", () => {
  const routing = {
    rules: [
      { from: "2027-01", to: "2027-06", splits: toFund(1) },
      { from: "2028-01", to: null, splits: toFund(2) },
    ],
    overrides: [
      { month: "2027-01", splits: toFund(3) },
      { month: "2027-12", splits: toFund(4) },
    ],
  };

  it.each([
    ["the month's own splits win over the rule's", "2027-01", toFund(3)],
    ["a rule's last month is its own", "2027-06", toFund(1)],
    ["a rule with no end", "2031-12-01", toFund(2)],
    ["the month's own splits need no rule", "2027-12", toFund(4)],
    ["between two rules: not assigned", "2027-07", null],
  ])("%s", (_name, month, splits) => {
    expect(extraPaycheckSplits(routing, month)).toEqual(splits);
  });
});

describe("extraPaycheckSavingsForYear", () => {
  it("counts each 3-payday month at the saved base net pay", () => {
    expect(extraPaycheckSavingsForYear([routed(1500)], 2027)).toEqual({
      total: 4500,
      noBasePay: [],
    });
  });

  it("leaves out a month nothing covers, and names no job for it", () => {
    // The rule ends in June: January only. December has its own splits: two.
    const job = routed(1500);
    job.extraPaycheckRouting.rules[0]!.to = "2027-06";
    expect(extraPaycheckSavingsForYear([job], 2027).total).toBe(1500);
    const december = [{ month: "2027-12", splits: toFund(2) }];
    const own = {
      ...job,
      extraPaycheckRouting: {
        ...job.extraPaycheckRouting,
        overrides: december,
      },
    };
    expect(extraPaycheckSavingsForYear([own], 2027).total).toBe(3000);
    const later = routed();
    later.extraPaycheckRouting.rules[0]!.from = "2028-01";
    expect(extraPaycheckSavingsForYear([later], 2027)).toEqual({
      total: 0,
      noBasePay: [],
    });
  });

  it("names a Savings routing with no saved base pay and adds nothing for it", () => {
    expect(extraPaycheckSavingsForYear([routed(), routed(1000)], 2027)).toEqual(
      { total: 3000, noBasePay: ["Example Works"] },
    );
  });

  it("counts each job's extra checks only inside its own days across a job change", () => {
    // The old job's last day is June 30: January only. The next starts July 1: July and December.
    const old = { ...routed(1500), endDate: "2027-06-30" };
    const next = { ...routed(2000), startDate: "2027-07-01" };
    expect(extraPaycheckSavingsForYear([old, next], 2027)).toEqual({
      total: 5500,
      noBasePay: [],
    });
  });

  it("leaves out a job in Budget mode or not paid biweekly, unnamed", () => {
    const budgetMode = { ...routed(), extraPaycheckRouting: { rules: [] } };
    const monthly = { ...routed(), payPeriod: "monthly" };
    expect(extraPaycheckSavingsForYear([budgetMode, monthly], 2027)).toEqual({
      total: 0,
      noBasePay: [],
    });
  });
});
