import { describe, it, expect } from "vitest";
import { resolveRetirementBudget } from "@/lib/pure/budget/retirement-budget";

const none = {
  name: "Base",
  retirementBudgetProfileId: null,
  retirementBudgetColumn: null,
  retirementBudgetAmount: null,
};
const active = { id: 1, isActive: true };
const lean = { id: 3, isActive: false };
const budgets = [active, lean];

describe("resolveRetirementBudget", () => {
  it("returns the Retirement Profile's own", () => {
    expect(
      resolveRetirementBudget(
        {
          name: "Base",
          retirementBudgetProfileId: 3,
          retirementBudgetColumn: 1,
          retirementBudgetAmount: "90000",
        },
        budgets,
      ),
    ).toEqual({
      profile: lean,
      pickGone: false,
      column: 1,
      annualExpenses: 90_000,
    });
  });

  it("keeps a typed $0 Retirement budget", () => {
    expect(
      resolveRetirementBudget({ ...none, retirementBudgetAmount: "0" }, budgets)
        .annualExpenses,
    ).toBe(0);
  });

  it("leaves out what the profile doesn't hold, so today's Budget applies", () => {
    const empty = {
      profile: active,
      pickGone: false,
      column: undefined,
      annualExpenses: undefined,
    };
    expect(resolveRetirementBudget(none, budgets)).toEqual(empty);
    expect(resolveRetirementBudget(undefined, budgets)).toEqual(empty);
  });

  it("reads a pick naming a gone Budget Profile as today's Budget, its column too", () => {
    const read = resolveRetirementBudget(
      { ...none, retirementBudgetProfileId: 9, retirementBudgetColumn: 1 },
      budgets,
    );
    expect(read).toMatchObject({ profile: active, pickGone: true });
    expect(read.column).toBeUndefined();
  });
});
