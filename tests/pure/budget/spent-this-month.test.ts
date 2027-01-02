import { describe, expect, it } from "vitest";
import { spentThisMonth } from "@/lib/pure/budget/spent-this-month";

describe("spentThisMonth: the budget app's spending of this month's budget", () => {
  it("adds the linked categories; a category that took in more than it spent counts $0", () => {
    expect(
      spentThisMonth({
        service: "ynab",
        actuals: [
          { budgeted: 1500, activity: -1500 },
          { budgeted: 500, activity: -300 },
          { budgeted: 0, activity: 40 },
        ],
      }),
    ).toEqual({ spent: 1800, budgeted: 2000, share: 0.9 });
  });

  it("is missing, never 0%, with no answer, no app, no linked category or nothing budgeted", () => {
    expect(spentThisMonth(undefined)).toBeNull();
    expect(spentThisMonth({ service: null, actuals: [] })).toBeNull();
    expect(spentThisMonth({ service: "actual", actuals: [] })).toBeNull();
    expect(
      spentThisMonth({
        service: "actual",
        actuals: [{ budgeted: 0, activity: -20 }],
      }),
    ).toBeNull();
  });
});
