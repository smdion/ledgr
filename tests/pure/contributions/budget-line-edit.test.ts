/** A linked contribution's amount set from its budget line: the unit it's stored in, or why not. */
import { describe, expect, it } from "vitest";
import { mergeContributionAccountEdit } from "@/lib/pure/contributions/budget-line-edit";

const entries = (contributionMethod: string | undefined, value: string) => ({
  "1": { contributionMethod, contributionValue: value, autoMaximize: true },
  "2": { contributionMethod: "fixed_monthly", contributionValue: "50" },
});

describe("mergeContributionAccountEdit", () => {
  // $260 a month is $3,120 a year: $120 for each of 26 checks.
  it.each([
    ["fixed_monthly", 0, "260"],
    ["fixed_annual", 0, "3120"],
    ["fixed_per_period", 26, "120"],
    [undefined, 0, "260"],
  ])("%s with %s checks a year stores %s", (method, periods, stored) => {
    const before = entries(method, "100");
    const next = mergeContributionAccountEdit(before, 1, 260, periods);
    expect(next).toEqual({
      ...before,
      "1": {
        contributionMethod: method ?? "fixed_monthly",
        contributionValue: stored,
        autoMaximize: true,
      },
    });
  });

  it("an account with no entry yet gets a monthly one", () => {
    expect(mergeContributionAccountEdit({}, 3, 80, 0)).toEqual({
      "3": { contributionMethod: "fixed_monthly", contributionValue: "80" },
    });
  });

  it("the same value changes nothing", () => {
    const before = entries("fixed_annual", "1000");
    expect(mergeContributionAccountEdit(before, 1, 1000 / 12, 0)).toBe(before);
  });

  it("an amount per check with no one pay schedule can't be saved", () => {
    const before = entries("fixed_per_period", "100");
    expect(mergeContributionAccountEdit(before, 1, 260, 0)).toBe(
      "no-pay-schedule",
    );
  });

  it("an account that is gone can't be saved", () => {
    expect(mergeContributionAccountEdit({}, 1, 260, undefined)).toBe("deleted");
  });

  it("a percent of pay is refused, never written as $0", () => {
    const before = entries("percent_of_salary", "5");
    expect(mergeContributionAccountEdit(before, 1, 260, 26)).toBe(
      "percent-of-pay",
    );
  });

  it("a method outside the known set throws", () => {
    const before = entries("fixed_weekly", "5");
    expect(() => mergeContributionAccountEdit(before, 1, 260, 26)).toThrow(
      /fixed_weekly/,
    );
  });
});
