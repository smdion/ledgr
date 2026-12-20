/** A retirement year's funding facts: its money gone, the spending still due, and the row's
 *  unmet need when the strategy sized the year's amount from the balance. */
import { roundToCents } from "../../../utils/math";
import { shortfallFloor } from "../gap-year-draw";
import type { yearExpensePart } from "./expense-need";
import type { EngineDecumulationYear } from "../types/projection-result";

/** Retirement money gone for the year: below the engine's materiality
 *  floor ($50 or 1% of the need) — gone in all but rounding. */
export function moneyGone(y: EngineDecumulationYear): boolean {
  return y.retirementBalance < (y.shortfallMaterialityFloor ?? 1);
}

/** What a retirement year asks of retirement money after tax: its need, or, when the strategy
 *  sized the amount from the balance (a need derived from the money), the Retirement budget
 *  less Social Security. A one-time expense is due on top, less what Social Security pays of it. */
export function dueAfterTax(y: EngineDecumulationYear): number {
  const expense = y.oneTimeExpense;
  if (y.amountFromBalance) {
    const due = y.budgetOnlyExpenses + (expense ? expense.need : 0);
    return Math.max(0, due - y.ssIncome);
  }
  return expense
    ? y.afterTaxNeed + expense.need - expense.fromSocialSecurity
    : y.afterTaxNeed;
}

/** The year still has spending due: its due amount is over its materiality floor. */
export const stillDue = (y: EngineDecumulationYear) =>
  dueAfterTax(y) > shortfallFloor(dueAfterTax(y));

/** What the year's shortfall settled (`fundingShortfallForYear`), as the row reads it. */
type YearShortfall = {
  deliveredAfterTax: number;
  irmaaPayment: { paid: number; unpaid: number };
  expense: ReturnType<typeof yearExpensePart>;
  expenseAlone: boolean;
  strategyUnmet: boolean;
};

/** The row with its one-time expense, and spending less what Social Security paid of it. */
function withExpense(
  { expense, expenseAlone }: YearShortfall,
  y: EngineDecumulationYear,
): EngineDecumulationYear {
  const { paidFromDraw: _drawn, ...part } = expense;
  return {
    ...y,
    spending: roundToCents(y.spending - part.fromSocialSecurity),
    oneTimeExpense: { ...part, ...(expenseAlone && { aloneUnmet: true }) },
  };
}

/** A balance-sized year with its money gone and a one-time expense: its spending is judged as a
 *  year with none (`withYearFunding`), then income past IRMAA and the Retirement budget pays the
 *  expense past what the draw paid of it. */
function paidFromIncome(
  { deliveredAfterTax, irmaaPayment, expense }: YearShortfall,
  y: EngineDecumulationYear,
): EngineDecumulationYear {
  const { need, withdrawal, taxCost, paidFromDraw } = expense;
  const income = y.ssIncome + deliveredAfterTax;
  const charge = irmaaPayment.paid + irmaaPayment.unpaid;
  const chargePaid = Math.min(charge, Math.max(0, income));
  const spare = income - chargePaid - y.budgetOnlyExpenses;
  const left = need - paidFromDraw;
  const fromSocialSecurity = Math.min(left, Math.max(0, spare));
  // Spending that drew its share is judged on the year's own floor, as its draw was.
  const due = Math.max(0, y.budgetOnlyExpenses - y.ssIncome);
  const budgetFloor = shortfallFloor(due);
  const drewNothing = y.totalWithdrawal - withdrawal < budgetFloor;
  const floor = drewNothing
    ? budgetFloor
    : (y.shortfallMaterialityFloor ?? budgetFloor);
  const budgetGap =
    drewNothing && due > floor ? Math.max(0, due - deliveredAfterTax) : 0;
  const spendingUnmet = budgetGap + charge - chargePaid;
  const unmetNeed = roundToCents(spendingUnmet + left - fromSocialSecurity);
  const unmetNeedMaterial = unmetNeed > floor;
  const paidBefore = expense.fromSocialSecurity + irmaaPayment.paid;
  // Each part of the unmet need is at most the whole, and none is left in a funded year.
  const partOf = (part: number | undefined) =>
    unmetNeedMaterial && part !== undefined
      ? Math.min(part, unmetNeed)
      : undefined;
  return {
    ...y,
    spending: roundToCents(
      y.spending + paidBefore - fromSocialSecurity - chargePaid,
    ),
    unmetNeed: unmetNeedMaterial ? unmetNeed : undefined,
    unmetNeedBasis: unmetNeedMaterial ? "after_tax" : undefined,
    unmetNeedMaterial,
    // As in any year short of its due: the strategy's amount itself was delivered.
    netUnmetNeed: undefined,
    penaltyAvoidedShortfall: partOf(y.penaltyAvoidedShortfall),
    nonRetirementShortfall: partOf(y.nonRetirementShortfall),
    oneTimeExpense: {
      need,
      withdrawal,
      taxCost,
      unmetNeed: roundToCents(left - fromSocialSecurity),
      fromSocialSecurity: roundToCents(fromSocialSecurity),
      ...(unmetNeedMaterial && spendingUnmet <= floor && { aloneUnmet: true }),
    },
  };
}

/** The row with its unmet need measured against what is due: a year whose money is gone with
 *  spending due and nothing drawn is short its due, and the IRMAA it couldn't pay. */
export function withYearFunding(
  shortfall: YearShortfall,
  year: EngineDecumulationYear,
): EngineDecumulationYear {
  const { deliveredAfterTax, irmaaPayment, expense } = shortfall;
  const y = expense.need > 0 ? withExpense(shortfall, year) : year;
  const due = dueAfterTax(y);
  // A draw short of what its strategy asked stays short, whatever income is left.
  if (
    expense.need > 0 &&
    y.amountFromBalance &&
    moneyGone(y) &&
    !shortfall.strategyUnmet
  )
    return paidFromIncome(shortfall, y);
  if (
    y.unmetNeedMaterial === true ||
    !moneyGone(y) ||
    !stillDue(y) ||
    y.totalWithdrawal >= shortfallFloor(due)
  )
    return y;
  const unmetNeed = Math.max(0, due - deliveredAfterTax) + irmaaPayment.unpaid;
  return {
    ...y,
    unmetNeed: roundToCents(unmetNeed),
    unmetNeedBasis: "after_tax",
    unmetNeedMaterial: true,
  };
}
