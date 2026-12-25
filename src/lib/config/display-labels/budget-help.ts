// The Budget page's summary rows' names and its tips, apart from the display-labels index so the
// other pages don't bundle them.

/** The budget summary's rows by name; a row that opens labels its toggle so. */
export const BUDGET_SUMMARY_ROW_NAMES = {
  gross: "Gross Income",
  taxes: "Taxes",
  preTax: "Pre-Tax Deductions",
  postTax: "After-Tax Deductions",
  takeHome: "Take-Home Pay",
  essential: "Essential",
  discretionary: "Discretionary",
  savings: "Savings",
} as const;

/** The Taxes row's lines. */
export const BUDGET_SUMMARY_TAX_NAMES = {
  federalWithholding: "Federal Withholding",
  ficaSS: "Social Security",
  ficaMedicare: "Medicare",
} as const;

/** The Savings row's last line: what is left once the sinking funds are paid. */
export const BUDGET_SUMMARY_UNALLOCATED_NAME = "Unallocated";

/** The tips on the summary rows that have one; Take-Home Pay's names the pay. */
export const BUDGET_SUMMARY_ROW_TIPS = {
  preTax:
    "Deducted from your paycheck before taxes, like 401(k), HSA, and health insurance premiums.",
  postTax:
    "Deducted from your paycheck after taxes, like Roth 401(k) contributions.",
  essential:
    "Bills and expenses you must pay regardless — these are included when calculating your emergency fund target.",
  discretionary:
    "Optional spending you could cut in a pinch — not counted toward your emergency fund.",
  savings:
    "Take-home pay minus all budgeted expenses. Sinking fund commitments and allocations below reflect the budget profile named above. Expanding shows sinking fund commitments and the unallocated remainder.",
} as const;

/** Take-Home Pay's tip: which pay the month counts. */
export function takeHomeTip(budgetNote: string): string {
  return `${budgetNote || "Regular monthly pay"}. Extra paycheck months are not included — that income is available outside the budget.`;
}

/** The Budget page's tips on its columns. */
export const BUDGET_TIPS = {
  modes:
    "Each column is a separate set of budget amounts — a spending level like 'Lean' vs 'Comfortable', or, weighted by months, parts of the year. Pay and contributions come from the active profiles.",
  weighted:
    "When on, the annual total blends each column's monthly amount by how many months of the year it applies — instead of just annualizing whichever column you're viewing (×12).",
};
