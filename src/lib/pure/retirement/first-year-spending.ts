/** The first retirement year's spending beside its Retirement budget: the Simulation bar's tile
 *  and the line above the year table read this one. */
import type { EngineYearProjection } from "@/lib/pure/engine/types/index";
import { firstSpendingYear } from "./spending-years";
import { strategySpending } from "./strategy-spending";
import { yearlyRate } from "./yearly-rate";

export type FirstYearSpending = {
  year: number;
  /** What the strategy has the household spend, and the year's Retirement budget: a part year's
   *  as a full year's. In that year's dollars. */
  spending: number;
  budget: number;
  /** The strategy sizes the amount from the balance, not from the Retirement budget. */
  fromBalance: boolean;
};

/** Null when no year of the plan spends. */
export function firstYearSpending(
  years: readonly EngineYearProjection[],
): FirstYearSpending | null {
  const first = firstSpendingYear(years);
  if (!first) return null;
  return {
    year: first.year,
    spending: yearlyRate(strategySpending(first), first.proRateFraction),
    budget: yearlyRate(first.budgetOnlyExpenses, first.proRateFraction),
    fromBalance: first.amountFromBalance,
  };
}
