/** How each strategy's spending reads the Retirement budget. */
import { describe, it, expect } from "vitest";
import {
  retirementBudgetUse,
  spendingAgainstBudget,
  spendingGrowsByRaise,
} from "@/lib/pure/retirement/strategy-spending";
import {
  WITHDRAWAL_STRATEGY_VALUES,
  getStrategyMeta,
  type BudgetUse,
  type SpendingRule,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";

/** The use each strategy has, by hand. */
const BUDGET_USE: Record<WithdrawalStrategyType, BudgetUse> = {
  fixed: "year_one_and_later",
  forgo_inflation_after_loss: "year_one_and_later",
  guyton_klinger: "year_one_and_later",
  spending_decline: "year_one",
  rmd_spending: "before_rmd_age",
  constant_percentage: "reference",
  endowment: "reference",
  vanguard_dynamic: "reference",
  vpw: "reference",
};

describe("retirementBudgetUse", () => {
  it.each(WITHDRAWAL_STRATEGY_VALUES)("%s", (key) => {
    const { spendingRule } = getStrategyMeta(key);
    expect(retirementBudgetUse(spendingRule)).toBe(BUDGET_USE[key]);
  });
  it("reads year 1 from yearOne, not from laterYears alone", () => {
    const rule: SpendingRule = { yearOne: "own_percent", laterYears: "raise" };
    expect(retirementBudgetUse(rule)).toBe("reference");
    expect(spendingGrowsByRaise(rule)).toBe(true);
  });
});

/** Each year's figures and answers, worked by hand on a $60,000 Retirement budget. */
describe("spendingAgainstBudget", () => {
  const budget60 = { budgetOnlyExpenses: 60_000, withdrawalSized: false };
  it("a year that spends its budget has no gap", () => {
    expect(
      spendingAgainstBudget({
        ...budget60,
        projectedExpenses: 60_000,
        spending: 58_000,
      }),
    ).toEqual({ spending: 60_000, budget: 60_000, gap: 0 });
  });
  it("a year above it reads a plus, one below it a minus", () => {
    const gapAt = (projectedExpenses: number) =>
      spendingAgainstBudget({ ...budget60, projectedExpenses, spending: 0 })
        .gap;
    expect(gapAt(66_000)).toBe(6_000);
    expect(gapAt(51_500.25)).toBe(-8_499.75);
  });
  it("a withdrawal-sized year reads what it left to spend, not the withdrawal", () => {
    expect(
      spendingAgainstBudget({
        ...budget60,
        withdrawalSized: true,
        projectedExpenses: 50_000,
        spending: 71_000,
      }),
    ).toEqual({ spending: 71_000, budget: 60_000, gap: 11_000 });
  });
  it("the year the money runs out reads what it delivered", () => {
    expect(
      spendingAgainstBudget({
        ...budget60,
        projectedExpenses: 60_000,
        spending: 0,
        netUnmetNeed: 45_000,
      }),
    ).toEqual({ spending: 15_000, budget: 60_000, gap: -45_000 });
  });
});

describe("spendingGrowsByRaise", () => {
  it("holds for Fixed, Forgo Inflation After Loss and Guardrails only", () => {
    expect(
      WITHDRAWAL_STRATEGY_VALUES.filter((key) =>
        spendingGrowsByRaise(getStrategyMeta(key).spendingRule),
      ).sort(),
    ).toEqual(["fixed", "forgo_inflation_after_loss", "guyton_klinger"]);
  });
});
