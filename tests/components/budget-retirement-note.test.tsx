/** The Budget page's retirement note links to the tab that holds the Retirement budget. */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BudgetRetirementNote } from "@/components/budget/budget-retirement-note";

vi.mock("@/lib/hooks/use-dashboard-projection", () => ({
  useDashboardProjection: () => ({
    data: {
      accumulationBudgetProfileId: null,
      accumulationBudgetColumn: 0,
      accumulationExpenses: 50_000,
      accumulationExpenseOverride: 50_000,
      decumulationBudgetProfileId: null,
      decumulationBudgetColumn: 0,
      decumulationExpenses: 40_000,
      decumulationExpenseOverride: 40_000,
      settings: { withdrawalStrategy: "fixed" },
    },
  }),
}));
vi.mock("@/lib/hooks/use-budget-profiles-list", () => ({
  useBudgetProfilesList: () => ({ data: [] }),
}));

describe("BudgetRetirementNote", () => {
  it("links to Profiles → Retirement", () => {
    render(<BudgetRetirementNote />);
    expect(
      screen.getByRole("link", {
        name: "change the Retirement budget on Profiles → Retirement",
      }),
    ).toHaveAttribute("href", "/profiles?tab=retirement");
  });
});
