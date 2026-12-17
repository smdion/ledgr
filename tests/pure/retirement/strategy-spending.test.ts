/** How each strategy's spending reads the Retirement budget. */
import { describe, it, expect } from "vitest";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import {
  WITHDRAWAL_STRATEGY_VALUES,
  getStrategyMeta,
  type SpendingRule,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import type { BudgetUse } from "@/lib/config/display-labels";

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
  });
});
