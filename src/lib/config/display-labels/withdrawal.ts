// The withdrawal reading's words.

/** The name of year 1's withdrawal from retirement accounts: the Dashboard row, Compare
 *  Plans and the withdrawal reading all read it. */
export const SUSTAINABLE_WITHDRAWAL_LABEL =
  "Sustainable withdrawal (before tax)";

/** What year 1's withdrawal is: before tax, in today's dollars, from the Retirement projection. */
export const SUSTAINABLE_WITHDRAWAL_TIP =
  "The first retirement year's withdrawal before tax, in today's dollars (from the Retirement projection).";

/** The name of any one year's draw from retirement accounts: the Retirement chart's line and
 *  year box. "Portfolio" is non-retirement money, so it is not used here. */
export const YEAR_WITHDRAWAL_LABEL = "Withdrawal (before tax)";

/** The name of the median of the Simulation's year 1 withdrawals: the report and the chat
 *  both read it. */
export const SIMULATED_SPENDING_LABEL =
  "Simulated sustainable withdrawal (median, before tax)";

/** Why the withdrawal figures are missing. */
export const WITHDRAWAL_ABSENT = {
  noSpendingYear: "No year of the plan spends from retirement money.",
} as const;
