/** Whether a savings recommendation's amount a month fits what the monthly budget leaves. A note
 *  only: it never changes the advice, its amount or its rank. */
import { roundToCents } from "@/lib/utils/math";

export type BudgetFit = {
  /** What the budget leaves a month, before savings goals; below zero: over the take-home pay. */
  left: number;
  /** How much of the recommended amount that doesn't cover; 0 when it fits. */
  shortBy: number;
};

/** `left` is computeMaxMonthlyFunding's. Undefined with nothing to judge: no budget or no pay. */
export function budgetFitOf(
  savePerMonth: number,
  left: number | null | undefined,
): BudgetFit | undefined {
  if (left == null) return undefined;
  const cents = roundToCents(left) + 0; // −0 reads as 0
  return {
    left: cents,
    shortBy: Math.max(0, roundToCents(roundToCents(savePerMonth) - cents)),
  };
}
