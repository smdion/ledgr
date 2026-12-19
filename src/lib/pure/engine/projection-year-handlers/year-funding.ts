/** A retirement year's funding facts: its money gone, the spending still due, and the row's
 *  unmet need when the strategy sized the year's amount from the balance. */
import { roundToCents } from "../../../utils/math";
import { shortfallFloor } from "../gap-year-draw";
import type { EngineDecumulationYear } from "../types/projection-result";

/** Retirement money gone for the year: below the engine's materiality
 *  floor ($50 or 1% of the need) — gone in all but rounding. */
export function moneyGone(y: EngineDecumulationYear): boolean {
  return y.retirementBalance < (y.shortfallMaterialityFloor ?? 1);
}

/** What a retirement year asks of retirement money after tax: its need, or, when the strategy
 *  sized the amount from the balance (a need derived from the money), the Retirement budget
 *  less Social Security. */
export function dueAfterTax(y: EngineDecumulationYear): number {
  return y.amountFromBalance
    ? Math.max(0, y.budgetOnlyExpenses - y.ssIncome)
    : y.afterTaxNeed;
}

/** The year still has spending due: its due amount is over its materiality floor. */
export const stillDue = (y: EngineDecumulationYear) =>
  dueAfterTax(y) > shortfallFloor(dueAfterTax(y));

/** The row with its unmet need measured against what is due: a year whose money is gone with
 *  spending due and nothing drawn is short its due, and the IRMAA it couldn't pay. */
export function withYearFunding(
  {
    deliveredAfterTax,
    irmaaPayment,
  }: { deliveredAfterTax: number; irmaaPayment: { unpaid: number } },
  y: EngineDecumulationYear,
): EngineDecumulationYear {
  const due = dueAfterTax(y);
  if (
    y.unmetNeedMaterial === true ||
    !moneyGone(y) ||
    !stillDue(y) ||
    y.totalWithdrawal >= shortfallFloor(due)
  )
    return y;
  const unmetNeed = Math.max(0, due - deliveredAfterTax) + irmaaPayment.unpaid;
  return { ...y, unmetNeed: roundToCents(unmetNeed), unmetNeedMaterial: true };
}
