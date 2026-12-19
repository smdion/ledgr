/** A Retirement Profile's "FI target spending" choice (`retirement_profiles.fi_spending`), also
 *  stored with a finalized year's FI target (`net_worth_annual.fi_spending`). Today's Budget is
 *  the default: the active Budget's yearly expenses. */
export const FI_SPENDING_VALUES = [
  "todays_budget",
  "retirement_budget",
] as const;
export type FiSpendingMode = (typeof FI_SPENDING_VALUES)[number];

/** The column default, on upgrade and for a new profile. */
export const FI_SPENDING_DEFAULT = "todays_budget" satisfies FiSpendingMode;
