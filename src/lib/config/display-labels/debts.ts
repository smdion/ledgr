// Debt labels: what the Liabilities page says about a loan, its tips and the House page's
// mortgage tip.

/** The House page's Mortgage Summary tip. */
export const HOUSE_TIP =
  "Basic mortgage info. Full amortization detail on the Liabilities page.";

/** The Liabilities page's loan tips. */
export const LOAN_TIPS = {
  monthsSaved:
    "How many months earlier you'll pay off vs. the original schedule, thanks to extra payments",
  totalInterest:
    "Total interest you'll pay over the full life of the loan, including the effect of extra payments",
  interestSaved:
    "Interest you've avoided by making extra payments compared to the original schedule",
  refinanceSavings:
    "Total interest saved (or added) after accounting for closing costs",
  refinanceChain:
    "Compares total interest across the full refinance chain (all intermediate and current loans) against what you would have paid staying on the original loan.",
  whatIf:
    "See how extra monthly or one-time payments would change your payoff date and total interest",
};

/** Shown in place of the refinance calculator once a loan's Paid Off Date is reached;
 *  `paidOffMonth` is the date as a month and year. */
export function loanPaidOffNote(
  loanName: string,
  paidOffMonth: string,
): string {
  return `${loanName} was paid off in ${paidOffMonth}, so there is nothing left to refinance.`;
}
