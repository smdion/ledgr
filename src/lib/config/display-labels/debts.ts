// Debt labels: what the Liabilities page says about a loan and the House page's mortgage tip.

/** The House page's Mortgage Summary tip. */
export const HOUSE_TIP =
  "Basic mortgage info. Full amortization detail on the Liabilities page.";

/** Shown in place of the refinance calculator once a loan's Paid Off Date is reached;
 *  `paidOffMonth` is the date as a month and year. */
export function loanPaidOffNote(
  loanName: string,
  paidOffMonth: string,
): string {
  return `${loanName} was paid off in ${paidOffMonth}, so there is nothing left to refinance.`;
}
