/** The Budget summary's inputs and rows. */

/** The household's paychecks as monthly figures, with their breakdown lines. */
export type PayrollBreakdown = {
  grossMonthly: number;
  federalWithholding: number;
  ficaSS: number;
  ficaMedicare: number;
  totalTaxes: number;
  preTaxLines: { name: string; monthly: number }[];
  totalPreTax: number;
  postTaxLines: { name: string; monthly: number }[];
  totalPostTax: number;
  netMonthly: number;
  takeHomeLines: { name: string; monthly: number }[];
  grossLines: { name: string; monthly: number }[];
  budgetNote: string;
};

export type ColumnResult = {
  totalMonthly: number;
  essentialTotal: number;
  discretionaryTotal: number;
};

export type SinkingFundLine = {
  id: number;
  name: string;
  monthlyContribution: number;
};

/** The summary's rows, in the order shown. */
export type BudgetSummaryRowId =
  | "gross"
  | "taxes"
  | "preTax"
  | "postTax"
  | "takeHome"
  | "essential"
  | "discretionary"
  | "savings";

/** The paycheck's tax lines. */
export type BudgetSummaryTaxPart =
  "federalWithholding" | "ficaSS" | "ficaMedicare";

/** What a breakdown line is: a person's or a deduction's line, a sinking
 *  fund, one of the taxes, or what Savings leaves unassigned. */
export type BudgetSummaryLineLabel =
  | { kind: "named"; name: string }
  | { kind: "fund"; name: string }
  | { kind: "tax"; part: BudgetSummaryTaxPart }
  | { kind: "unallocated" };

/** A monthly figure per budget column, and a weighted budget's typical
 *  month (null when the budget isn't weighted). */
export type BudgetSummaryFigures = {
  columns: number[];
  blended: number | null;
};

export type BudgetSummaryLine = BudgetSummaryFigures & {
  key: string;
  label: BudgetSummaryLineLabel;
};

export type BudgetSummaryRow = BudgetSummaryFigures & {
  id: BudgetSummaryRowId;
  /** The lines the row opens to; empty when it doesn't open. */
  lines: BudgetSummaryLine[];
  /** Savings only: how far the sinking funds pass the savings, per column
   *  and blended; null where they fit or aren't judged. */
  over: { columns: (number | null)[]; blended: number | null } | null;
};
