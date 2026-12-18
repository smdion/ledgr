import { describe, expect, it } from "vitest";
import {
  fiRecordOf,
  fiTargetToStore,
  recordedFiTarget,
} from "@/lib/pure/net-worth/recorded-fi-target";
import { fiProgressAgainst } from "@/lib/pure/net-worth/fi-target";

describe("a finalized year's recorded FI target", () => {
  it("stores the target in whole cents beside its spending choice", () => {
    expect(fiTargetToStore(123456.789, "todays_budget")).toEqual({
      fiTarget: "123456.79",
      fiSpending: "todays_budget",
    });
    expect(fiTargetToStore(null, "retirement_budget")).toEqual({
      fiTarget: null,
      fiSpending: "retirement_budget",
    });
  });

  it("reads a whole pair, and a Retirement budget Social Security covered as no target", () => {
    expect(
      recordedFiTarget({ fiTarget: "250000.00", fiSpending: "todays_budget" }),
    ).toEqual({ fiTarget: 250000, fiSpending: "todays_budget" });
    expect(
      recordedFiTarget({ fiTarget: null, fiSpending: "retirement_budget" }),
    ).toEqual({ fiTarget: null, fiSpending: "retirement_budget" });
  });

  it("reads none, or any other half of a pair, as not recorded", () => {
    expect(recordedFiTarget({ fiTarget: null, fiSpending: null })).toBeNull();
    expect(
      recordedFiTarget({ fiTarget: "250000.00", fiSpending: null }),
    ).toBeNull();
    expect(
      recordedFiTarget({ fiTarget: null, fiSpending: "todays_budget" }),
    ).toBeNull();
  });

  it("records today's target from the FI basis, with the mode it covers", () => {
    const basis = {
      annualExpenses: 60000,
      fiRate: 0.04,
      fiRateIsDefault: false,
    };
    expect(
      fiRecordOf({ ...basis, spending: { mode: "todays_budget" } }),
    ).toEqual({ fiTarget: "1500000.00", fiSpending: "todays_budget" });
    // A Retirement budget with no projection covers Today's Budget, and says so.
    expect(
      fiRecordOf({
        ...basis,
        spending: { mode: "todays_budget", noProjection: true },
      }),
    ).toEqual({ fiTarget: "1500000.00", fiSpending: "todays_budget" });
    expect(
      fiRecordOf({
        ...basis,
        spending: {
          mode: "retirement_budget",
          retirementBudget: 70000,
          socialSecurity: 22000,
          budgetIssues: ["column_unreadable"],
        },
      }),
    ).toEqual({ fiTarget: "1200000.00", fiSpending: "retirement_budget" });
    expect(
      fiRecordOf({
        ...basis,
        spending: {
          mode: "retirement_budget",
          retirementBudget: 20000,
          socialSecurity: 22000,
        },
      }),
    ).toEqual({ fiTarget: null, fiSpending: "retirement_budget" });
  });

  it("measures progress against a target, and none without one", () => {
    expect(fiProgressAgainst(400000, 100000)).toBe(0.25);
    expect(fiProgressAgainst(null, 100000)).toBeNull();
  });
});
