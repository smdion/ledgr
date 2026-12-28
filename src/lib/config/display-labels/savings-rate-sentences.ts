// The savings rate reading's sentence for each verdict: which rate leads and why; and the
// breakdown's line names, their tips and each view's suffix.
import { taxTypeLabel } from "./tax-treatments";

/** The pay the savings rate divides by, in a sentence's words. */
export const SAVINGS_RATE_PAY = "salary, bonus and cash other pay";

/** The savings rate breakdown's line names, by tax treatment. */
export const SAVINGS_LINE_LABELS = {
  preTax: taxTypeLabel("preTax"),
  taxFree: taxTypeLabel("taxFree"),
  afterTax: taxTypeLabel("afterTax"),
  hsa: taxTypeLabel("hsa"),
  match: "Employer match",
};

/** The savings rate breakdown's line tips, by tax treatment. */
export const SAVINGS_LINE_HELP = {
  preTax:
    "Traditional contributions. Reduces taxable income now, taxed on withdrawal in retirement.",
  taxFree:
    "Roth contributions. No tax break now, but withdrawals in retirement are tax-free.",
  afterTax: "Taxable/brokerage contributions (after-tax) within this group.",
  hsa: "HSA contributions within this group. Triple tax-advantaged — not Traditional or Roth.",
  match: "Employer contributions on top of your own.",
};

/** The savings rate's suffix in each view. */
export const SAVINGS_VIEW_SUFFIX = {
  projected: "/year",
  blended: " est. this year",
  ytd: " so far",
} as const;

/** In a savings rate's place, Year to date, before the first check of the year. */
export const NO_PAY_YET = "No pay yet";

export const SAVINGS_RATE_SENTENCES = {
  matchCounted: "The savings rate counts the employer match",
  matchLeftOut:
    "The savings rate leaves the employer match out, as the match switch is set",
  matchLeftOutAboveLine:
    "The savings rate leaves the employer match out: the household's pay is at or above the high-income line",
  matchCountedAboveLine:
    "The savings rate counts the employer match, which isn't meaningful at or above the high-income line",
  noPayYet: "No pay counts so far this year, so there's no savings rate yet",
  noPay:
    "There's no pay to divide by in this view, so there's no savings rate: the Paycheck page sets up jobs and contribution accounts",
} as const;
