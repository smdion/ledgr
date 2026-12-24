/** A retirement year's draw need with its one-time expenses: the recurring need, then what the
 *  expenses add to it. With none, the recurring need is the year's and nothing is sized again. */
import { surplusCreditFor } from "../draw-cost";
import {
  NO_EXPENSE,
  incomeBeyond,
  oneTimeExpenseDraw,
  oneTimeExpenseOf,
} from "../one-time-expenses";
import { estimateYearDraw } from "./draw-estimate";
import { yearNeed } from "./year-need";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

type RecurringNeed = ReturnType<typeof yearNeed>;

/** The year's whole need, which the draw reads, with `recurring`, the need without the expense,
 *  which the row reads. Social Security past spending and its tax pays the expense first; the rest
 *  is drawn with its own tax, even where the household's spending isn't grossed up. */
export function yearDrawNeed(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  start: Parameters<typeof yearNeed>[3],
) {
  const recurring = yearNeed(ctx, state, thisYear, start);
  const expense = oneTimeExpenseOf(ctx.input, thisYear.year);
  if (expense === 0)
    return { ...recurring, recurring, expenseCost: 0, oneTime: null };
  const { afterTaxNeed, taxEstimate, pay } = recurring;
  const { estimatedTax, estimatedPenalty } = taxEstimate;
  const credit = surplusCreditFor(recurring.ssSurplus, estimatedTax);
  const fromSocialSecurity = Math.min(expense, recurring.ssSurplus - credit);
  const ssSurplus = recurring.ssSurplus - fromSocialSecurity;
  const due = expense - fromSocialSecurity;
  const brings = recurringBrings(state, thisYear, recurring, credit);
  const taxRates = { ...thisYear.taxRates, grossUpForTaxes: true };
  const { rmdFloor, rmdPins } = start;
  const whole =
    due > 0
      ? estimateYearDraw(
          ctx,
          state,
          { ...thisYear, taxRates },
          { afterTaxNeed: brings + due, pay, ssSurplus, rmdFloor, rmdPins },
        )
      : taxEstimate;
  const { targetWithdrawal } = whole;
  return {
    ...recurring,
    afterTaxNeed: afterTaxNeed + due,
    ssSurplus,
    taxEstimate: whole,
    targetWithdrawal,
    recurring,
    expenseCost:
      whole.estimatedTax +
      whole.estimatedPenalty -
      (estimatedTax + estimatedPenalty),
    oneTime: {
      expense,
      fromSocialSecurity,
      due,
      income: incomeBeyond(whole, taxEstimate),
      spending: {
        targetWithdrawal: recurring.targetWithdrawal,
        delivered: brings - credit,
      },
    },
  };
}

/** The expense's part of the year as drawn: its withdrawal, cost and unmet money, what Social
 *  Security paid of it and what the draw paid. Every part is 0 in a year with none. */
export function yearExpensePart(
  { oneTime, targetWithdrawal }: ReturnType<typeof yearDrawNeed>,
  drawn: { totalWithdrawal: number; delivered: number },
) {
  if (oneTime === null) return { ...NO_EXPENSE, paidFromDraw: 0 };
  const { expense, due, fromSocialSecurity, spending } = oneTime;
  const part = oneTimeExpenseDraw(due, {
    spending,
    targetWithdrawal,
    withdrawal: drawn.totalWithdrawal,
    delivered: drawn.delivered,
  });
  const paidFromDraw = due - part.unmetNeed;
  return { ...part, need: expense, fromSocialSecurity, paidFromDraw };
}

/** What the recurring draw is meant to bring after tax, Social Security's credit counted: its
 *  need, or, where nothing grosses it up, what it asks less its cost (below $0 past its tax). */
function recurringBrings(
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  { afterTaxNeed, taxEstimate }: RecurringNeed,
  credit: number,
) {
  const cost = taxEstimate.estimatedTax + taxEstimate.estimatedPenalty - credit;
  if (state.portfolioWithdrawal !== null)
    return state.portfolioWithdrawal * thisYear.setup.spendingShare - cost;
  return thisYear.taxRates.grossUpForTaxes === false
    ? afterTaxNeed - cost
    : afterTaxNeed;
}
