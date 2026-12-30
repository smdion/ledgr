import {
  EARLY_ACCESS_NOT_COVERED,
  HSA_DRAW_TREATMENT,
} from "./eligibility-labels";

// A line that also shows beside its number is named here, so that page and the
// list read the same words.

/** Beside the tax figures on Paycheck, Taxes and Relocation. */
export const STATE_TAX_NOT_COVERED =
  "State and local income tax is left out: every tax figure is federal.";

/** Beside the match on Paycheck and Contributions. */
export const MATCH_TRUE_UP_NOT_COVERED =
  "If you reach the 401(k) limit before December and your employer doesn't true up, you can lose match. Ledgr spreads contributions over every paycheck, so it doesn't show this.";

/** Beside the limits on Contributions. */
export const ROTH_CATCHUP_NOT_COVERED =
  "From 2026, high earners' 401(k) and 403(b) catch-up must go in as Roth. Ledgr keeps it in the account type you chose, so split the row yourself.";

/** Beside the limits on Contributions. */
export const TOTAL_LIMIT_NOT_COVERED =
  "Ledgr doesn't check the IRS limit on your money and your employer's together in one 401(k) or 403(b). Only a very large employer contribution reaches it.";

/** Why there is no one return to work out (`returnCoverage`). `noFilingStatus`: none is set, so
 *  Ledgr asks. `thirdAdultWithPay`: an adult with pay beside a couple on a joint return.
 *  `twoReturns`: two adults with pay on a status that takes one person, so each files their own. */
export type ReturnNotCovered =
  "noFilingStatus" | "thirdAdultWithPay" | "twoReturns";

/** Why the Projection, which puts everyone's income on one return, is wrong for a household.
 *  `twoRetired`: two adults without pay on a status that takes one person. There is no pay to tax
 *  yet, so only the Projection says so. */
export type ProjectionNotCovered =
  Exclude<ReturnNotCovered, "noFilingStatus"> | "twoRetired";

const ONE_RETURN_IF_MARRIED =
  "Ledgr works out one federal return, for one or two adults. If you're married and file together, an admin can set the filing status to Married filing jointly.";

/** In place of the household's tax: on Taxes, the Dashboard and in the chat. */
export const RETURN_NOT_COVERED: Readonly<Record<ReturnNotCovered, string>> = {
  noFilingStatus:
    "No filing status is set, so Ledgr can't work out your federal tax. An admin can choose one on the Taxes page.",
  twoReturns: `Not covered: two people with pay who file separate tax returns. ${ONE_RETURN_IF_MARRIED}`,
  thirdAdultWithPay:
    "Not covered: a third adult with pay. Ledgr works out one federal return, for one or two adults. If someone listed is your child or files their own return, an admin can remove them under Settings → People.",
};

/** Beside the household's tax, on Taxes, the Dashboard and in the chat, when a third adult without
 *  pay is listed (`returnCoverage`). */
export const THIRD_ADULT_LEFT_OUT =
  "This tax is for one return. A third adult's own return, if they file one, isn't included.";

/** With the Projection's notes: its figures still show, so the line says what is wrong with them.
 *  With no filing status there are none (`no_filing_status`, not-configured.ts). */
export const projectionNotCovered = (reason: ProjectionNotCovered): string =>
  `${
    reason === "twoRetired"
      ? `Not covered: two people who file separate tax returns. ${ONE_RETURN_IF_MARRIED}`
      : RETURN_NOT_COVERED[reason]
  } This projection puts everyone's income on one return, so its tax, and how long the money lasts, can be badly wrong.`;

/** What the retirement plan doesn't include, one line each, listed under the
 *  projection on the Retirement page. A change that models one deletes its
 *  line; each line's comment names the docs row that tracks it. A rare rule
 *  goes in one of the two "Unusual" lines at the end, not on its own. */
export const PLAN_EXCLUSIONS: readonly string[] = [
  // TAX-01: federal tax only.
  STATE_TAX_NOT_COVERED,
  // TAX-02 Gaps: no other income. CALCULATIONS § Rules Ledgr doesn't model:
  // yearly brokerage dividends and interest.
  "Pensions, annuities, dividends and interest aren't counted as income. A brokerage's yearly tax isn't charged, so its balance can read high, and Medicare surcharges and other income limits don't see that income.",
  // CALCULATIONS § Rules Ledgr doesn't model: survivor step-up at a first death.
  "A first death: both spouses are planned to the end, with no survivor benefit, lower spending or single-filer tax.",
  // RET-12, WDR-21 Gaps; CALCULATIONS § Rules Ledgr doesn't model: IRC 1014.
  "An heir's step-up in basis: strategy rankings tax a brokerage's gain left at the end as if sold.",
  // RET-21: locked money is locked until 59½, or the Rule of 55 for the plan of the job left.
  EARLY_ACCESS_NOT_COVERED,
  // RET-23: an HSA draw isn't checked against the year's medical costs.
  HSA_DRAW_TREATMENT,
  // ENG-07: contributions are credited before the year's growth; draws leave at its start.
  "Timing inside a year: contributions earn a full year of growth, and retirement withdrawals leave in January.",
  // ENG-15 Gaps: the retirement year's work months aren't drawn for.
  "In the year the last of you retires, pay is taken to cover spending in the months you work, even if you spend more.",
  // TAX-03; `lib/pure/tax/tax.ts`.
  "Itemized deductions: every year takes the standard deduction.",
  // CALCULATIONS § Rules Ledgr doesn't model: Medicare Part B and D base premiums.
  "Standard Medicare Part B and D premiums: only the income surcharge is counted, so put them in your Retirement budget.",
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 36B.
  "Health insurance before 65: Ledgr doesn't price it, or a marketplace (ACA) subsidy, so put the premium you expect to pay in your Retirement budget.",
  // TAX-22; CALCULATIONS § Rules Ledgr doesn't model: later years' senior deduction.
  "The senior deduction after the first year is phased out on the year before's income, so tax can read high the year after you stop work.",
  // TAX-34 Gaps: working years only, capped at the tax owed; no other credit.
  "Tax credits other than the child tax credit, and that credit in retired years or as a refund: tax can read higher than you'd owe.",
  // LIM-06, LIM-18 Gaps.
  MATCH_TRUE_UP_NOT_COVERED,
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 414(v)(7).
  ROTH_CATCHUP_NOT_COVERED,
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 415(c).
  TOTAL_LIMIT_NOT_COVERED,
  // LIM-08 Gaps: coverage after a job ends, and the per-spouse family ceiling.
  "When an HSA job ends, its limit ends too, even if other coverage goes on. Each spouse's share of a family limit isn't worked out.",
  // LIM-06: no input for money put in at an employer that isn't a job.
  // TAX-33; CALCULATIONS § Rules Ledgr doesn't model: IRC 219(g).
  "Plans Ledgr can't see: money put in at an employer you haven't entered doesn't count against this year's limit, and a pension or such a plan doesn't shrink the IRA deduction.",
  // `household-timeline.ts`: ages count from the primary person.
  "Ages: Money Guy's growth rate, growth rates typed by age and the built-in mixes use the primary person's age. The mixes count the household retired when the last earner retires.",
  // TAX-01 Gaps; `returnCoverage`.
  "A second tax return: two people with pay who aren't married, or a third adult with pay, aren't covered.",
  // ENG-20 Gaps: average cost.
  "Brokerage cost basis by lot: a sale takes its share of the account's whole gain (average cost), and losses aren't realized.",
  // SIM-18 Gaps: growth is before fund fees.
  "Fund fees: returns are before fees. A 0.05% yearly fee takes about 1.5% off the balance over 30 years, and 0.5% about 14%.",
  // CALCULATIONS § Rules Ledgr doesn't model: the Social Security earnings test.
  "The Social Security earnings limit: no benefit is held back if you claim early and keep working.",
  // No input for Form 8606 basis.
  "After-tax money in a Traditional IRA: it is taxed again when you take it out.",
  // ESPP shows its discount as match; a sale's ordinary income isn't figured.
  "The tax on a stock plan's discount when you sell the shares.",
  // PAY-06, PAY-10: one set of pay rules for every job.
  "Pay: every job pays Social Security tax, unpaid leave isn't taken off, and weekly pay's fifth check of a month isn't shown as extra (yearly totals are right).",
  // TAX-01, TAX-03 Gaps: no MFS, no blindness add-on.
  "Unusual tax filers aren't covered, such as married filing separately, self-employment, or someone claimed as a dependent.",
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 457(b), 402(g)(7), 6433, 408(d)(8);
  // DESIGN § Contributions and limits: the match is always traditional.
  "Unusual plan rules aren't covered, such as 457(b) and SIMPLE limits, a Roth employer match, a charitable gift from an IRA, or putting off your first required withdrawal.",
];
