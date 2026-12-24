import { describe, it, expect } from "vitest";
import { resolveRetirementBudget } from "@/lib/pure/budget/retirement-budget";
import {
  GONE_RETIREMENT_BUDGET_PROFILE_NOTE,
  retirementBudgetIssueNote,
} from "@/lib/config/display-labels/retirement-projection";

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
      issues: [],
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
      issues: [],
    };
    expect(resolveRetirementBudget(none, budgets)).toEqual(empty);
    expect(resolveRetirementBudget(undefined, budgets)).toEqual(empty);
  });

  it("reads a pick naming a gone Budget Profile as today's Budget, its column too, as an issue", () => {
    const read = resolveRetirementBudget(
      { ...none, retirementBudgetProfileId: 9, retirementBudgetColumn: 1 },
      budgets,
    );
    expect(read).toMatchObject({ profile: active, pickGone: true });
    expect(read.column).toBeUndefined();
    expect(read.issues).toEqual(["profile_gone"]);
  });

  it("says nothing of a gone pick when an amount is typed: it spends no profile", () => {
    const read = resolveRetirementBudget(
      { ...none, retirementBudgetProfileId: 9, retirementBudgetAmount: "100" },
      budgets,
    );
    expect(read.pickGone).toBe(true);
    expect(read.issues).toEqual([]);
  });

  it.each([["abc"], ["-5"], [""]])(
    "leaves out a saved amount %j, as an issue",
    (amount) => {
      const read = resolveRetirementBudget(
        { ...none, retirementBudgetAmount: amount },
        budgets,
      );
      expect(read.annualExpenses).toBeUndefined();
      expect(read.issues).toEqual(["amount_unreadable"]);
    },
  );

  it("leaves out a saved column below 0, as an issue", () => {
    const read = resolveRetirementBudget(
      { ...none, retirementBudgetColumn: -1 },
      budgets,
    );
    expect(read.column).toBeUndefined();
    expect(read.issues).toEqual(["column_unreadable"]);
  });
});

describe("retirementBudgetIssueNote", () => {
  it("words each issue, naming the profile where it saved the value", () => {
    expect(retirementBudgetIssueNote("profile_gone", "Base")).toBe(
      GONE_RETIREMENT_BUDGET_PROFILE_NOTE,
    );
    expect(retirementBudgetIssueNote("amount_unreadable", "Base")).toBe(
      `The Retirement budget amount saved in Retirement Profile "Base" can't be read, so this spends the budget's lines. An admin can set it again on Profiles → Retirement.`,
    );
    expect(retirementBudgetIssueNote("column_unreadable", "Base")).toBe(
      `The Retirement budget column saved in Retirement Profile "Base" can't be read, so this uses the active column. An admin can set it again on Profiles → Retirement.`,
    );
  });
});
