/** A retirement year's funding facts: its money gone, the spending still due, and whether the
 *  year went unfunded. The plan judge (plan-outcome.ts) and the stability readings read them. */
import { shortfallFloor } from "../engine";
import type { EngineDecumulationYear } from "../engine/types";

/** Retirement money gone for the year: below the engine's materiality
 *  floor ($50 or 1% of the need) — gone in all but rounding. */
export function moneyGone(y: EngineDecumulationYear): boolean {
  return y.retirementBalance < (y.shortfallMaterialityFloor ?? 1);
}

/** What a retirement year asks of retirement money after tax: its need, or, when the strategy
 *  sized the amount from the balance (a need derived from the money), the Retirement budget
 *  less Social Security. */
function dueAfterTax(y: EngineDecumulationYear): number {
  return y.amountFromBalance
    ? Math.max(0, y.budgetOnlyExpenses - y.ssIncome)
    : y.afterTaxNeed;
}

/** The year still has spending due: its due amount is over its materiality floor. */
export const stillDue = (y: EngineDecumulationYear) =>
  dueAfterTax(y) > shortfallFloor(dueAfterTax(y));

/** A year the plan judge fails: its need went materially unmet, or its money was gone with
 *  spending still due and nothing found to draw. */
export function yearUnfunded(y: EngineDecumulationYear): boolean {
  if (y.unmetNeedMaterial) return true;
  return (
    moneyGone(y) &&
    stillDue(y) &&
    y.totalWithdrawal < shortfallFloor(dueAfterTax(y))
  );
}
