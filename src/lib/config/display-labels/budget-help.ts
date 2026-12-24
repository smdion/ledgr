// The Budget page's summary rows' names and its tips, apart from the display-labels index so the
// other pages don't bundle them.

/** The budget summary rows that open, by name; each one's toggle is labelled so. */
export const BUDGET_SUMMARY_ROW_NAMES = {
  gross: "Gross Income",
  taxes: "Taxes",
  preTax: "Pre-Tax Deductions",
  postTax: "After-Tax Deductions",
  takeHome: "Take-Home Pay",
  savings: "Savings",
} as const;

/** The Budget page's tips on its columns and what is left. */
export const BUDGET_TIPS = {
  modes:
    "Each column is a separate set of budget amounts — a spending level like 'Lean' vs 'Comfortable', or, weighted by months, parts of the year. Pay and contributions come from the active profiles.",
  weighted:
    "When on, the annual total blends each column's monthly amount by how many months of the year it applies — instead of just annualizing whichever column you're viewing (×12).",
  leftOver:
    "Take-home pay minus all budgeted expenses. Sinking fund commitments and allocations below reflect the budget profile named above. Expanding shows sinking fund commitments and the unallocated remainder.",
};
