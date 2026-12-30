/** The FI basis (lib/pure/net-worth/fi-basis.ts): the active Retirement Profile's FI rate and FI target spending. */
import { describe, expect, it } from "vitest";
import {
  activeFiRate,
  activeFiSpendingMode,
  fiFigures,
} from "@/lib/pure/net-worth/fi-basis";
import {
  TODAYS_BUDGET_SPENDING,
  retirementBudgetSpending,
} from "@/lib/pure/net-worth/fi-target";

describe("activeFiRate", () => {
  it("reads the active profile's FI rate, not another profile's", () => {
    expect(
      activeFiRate(
        [{ key: "active_retirement_profile_id", value: 2 }],
        [
          { id: 1, fiRate: "0.05" },
          { id: 2, fiRate: "0.03" },
        ],
      ),
    ).toEqual({ fiRate: 0.03, fiRateIsDefault: false });
  });

  it("reads the default FI rate with no profile, or a profile whose rate is empty", () => {
    for (const profiles of [[], [{ id: 1, fiRate: null }]])
      expect(activeFiRate([], profiles)).toEqual({
        fiRate: 0.04,
        fiRateIsDefault: true,
      });
  });
});

describe("activeFiSpendingMode", () => {
  it("reads the active profile's choice, not another profile's", () => {
    expect(
      activeFiSpendingMode(
        [{ key: "active_retirement_profile_id", value: 2 }],
        [
          { id: 1, fiSpending: "todays_budget" },
          { id: 2, fiSpending: "retirement_budget" },
        ],
      ),
    ).toBe("retirement_budget");
  });

  it("reads Today's Budget with no profile", () => {
    expect(activeFiSpendingMode([], [])).toBe("todays_budget");
  });
});

describe("fiFigures", () => {
  const basis = { annualExpenses: 60000, fiRate: 0.04, fiRateIsDefault: false };

  it("Today's Budget: the basis' Budget over its rate", () => {
    expect(fiFigures({ ...basis, spending: TODAYS_BUDGET_SPENDING })).toEqual({
      ...basis,
      fiTarget: 1_500_000,
      fiSpendingBasis: {
        mode: "todays_budget",
        noProjection: false,
        budgetIssues: [],
        socialSecurityMark: null,
      },
    });
  });

  it("Retirement budget: the basis' spending over its rate, with no spending amounts", () => {
    const spending = retirementBudgetSpending(70000, [{ annualAmount: 22000 }]);
    const figures = fiFigures({ ...basis, spending });
    expect(figures.fiTarget).toBeCloseTo(1_200_000, 2);
    expect(figures).not.toHaveProperty("spending");
    expect(figures.fiSpendingBasis).toEqual({
      mode: "retirement_budget",
      noProjection: false,
      budgetIssues: [],
      socialSecurityMark: null,
    });
  });

  it("carries the Retirement budget's issues and the no-projection fallback", () => {
    const spending = {
      ...retirementBudgetSpending(70000, []),
      budgetIssues: ["profile_gone" as const],
    };
    expect(fiFigures({ ...basis, spending }).fiSpendingBasis).toEqual({
      mode: "retirement_budget",
      noProjection: false,
      budgetIssues: ["profile_gone"],
      socialSecurityMark: null,
    });
    expect(
      fiFigures({
        ...basis,
        spending: { mode: "todays_budget", noProjection: true },
      }).fiSpendingBasis,
    ).toEqual({
      mode: "todays_budget",
      noProjection: true,
      budgetIssues: [],
      socialSecurityMark: null,
    });
  });
});
