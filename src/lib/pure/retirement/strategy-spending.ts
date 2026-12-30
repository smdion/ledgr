import type {
  BudgetUse,
  SpendingRule,
} from "@/lib/config/withdrawal-strategies";
import { roundToCents } from "@/lib/utils/math";

/** Year 1 spends the Retirement budget (Fixed, Forgo, Spending Decline, Guardrails). */
export function seedsFromBudget({ yearOne }: SpendingRule): boolean {
  return yearOne === "budget" || yearOne === "budget_anchor";
}

/** Whether the rule grows later years' spending by the Spending raise, whatever set year 1. */
export function spendingGrowsByRaise(
  rule: Pick<SpendingRule, "laterYears">,
): boolean {
  return rule.laterYears === "raise";
}

/** How the rule's spending reads the Retirement budget: until the RMD age; not at all when year 1
 *  isn't the budget (only the reference); else every year when later years raise it, or year 1. */
export function retirementBudgetUse(rule: SpendingRule): BudgetUse {
  if (rule.budgetUntil) return "before_rmd_age";
  if (!seedsFromBudget(rule)) return "reference";
  return spendingGrowsByRaise(rule) ? "year_one_and_later" : "year_one";
}

/**
 * What the strategy has the household spend in a retirement year, for every spending reader. A
 * withdrawal-sized year uses `spending` (withdrawal after tax plus Social Security); any other
 * uses `projectedExpenses`, since with gross-up off `spending` is short by the tax on purpose.
 */
export function strategySpending(y: {
  withdrawalSized: boolean;
  spending: number;
  projectedExpenses: number;
}): number {
  return y.withdrawalSized ? y.spending : y.projectedExpenses;
}

/**
 * What a retirement year delivered to spend ("vs budget"): a withdrawal-sized year's `spending`;
 * else the strategy's amount less its material shortfall (`netUnmetNeed`, after tax), never below
 * 0. With none (also a year short only of its due, `withYearFunding`) it delivered it all.
 */
export function deliveredSpending(y: {
  withdrawalSized: boolean;
  spending: number;
  projectedExpenses: number;
  netUnmetNeed?: number;
}): number {
  if (y.withdrawalSized || y.netUnmetNeed === undefined)
    return strategySpending(y);
  return Math.max(0, y.projectedExpenses - y.netUnmetNeed);
}

/** What a retirement year delivered to spend beside its Retirement budget: the year table's two
 *  columns and the stability reading. `gap` is above (+) or below (−) the budget, to the cent. */
export function spendingAgainstBudget(
  y: Parameters<typeof deliveredSpending>[0] & { budgetOnlyExpenses: number },
) {
  const spending = deliveredSpending(y);
  const budget = y.budgetOnlyExpenses;
  return { spending, budget, gap: roundToCents(spending - budget) };
}
