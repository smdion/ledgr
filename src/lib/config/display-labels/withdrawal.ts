// The names of year 1's withdrawal, and the withdrawal reading's words.

/** The plan's first year of withdrawals: the Retirement timeline, the printed report and the
 *  plan settings reading. */
export const WITHDRAWALS_START_LABEL = "Withdrawals start";

/** The name of year 1's withdrawal from retirement accounts: the Dashboard row, Compare
 *  Plans and the withdrawal reading all read it. */
export const SUSTAINABLE_WITHDRAWAL_LABEL =
  "Sustainable withdrawal (before tax)";

/** Year 1's withdrawal as the Coast FIRE card and its chat figure name it: the plan's own first
 *  draw, spending plus its tax. Elsewhere it is `SUSTAINABLE_WITHDRAWAL_LABEL`. */
export const FIRST_YEAR_WITHDRAWAL_LABEL =
  "First-year withdrawal (spending + tax)";

/** What year 1's withdrawal is: before tax, in today's dollars, from the Retirement projection. */
export const SUSTAINABLE_WITHDRAWAL_TIP =
  "The first retirement year's withdrawal before tax, in today's dollars (from the Retirement projection).";

/** The name of the first retirement year's draw as a share of the balance carried into it
 *  (yearOneRate): the Projection Health table's column, the plan settings reading and the
 *  Simulation's tile. */
export const FIRST_YEAR_RATE_LABEL = "First-year rate";

/** What the first-year rate is (yearOneRate): the draw differs by how the strategy sizes it. */
export const FIRST_YEAR_RATE_TIP =
  "The first retirement year's draw from savings, as a share of the balance carried into it. The draw is that year's spending less Social Security, before tax, or the whole withdrawal, tax included, when the strategy sizes it from your balance.";

/** The name of the rate Guardrails defends (the engine's strategyAnchorRate): the Simulation's
 *  tile and its panel's row. */
export const ANCHOR_RATE_LABEL = "Anchor rate";

/** What the anchor rate is. */
export const ANCHOR_RATE_TIP =
  "The rate your strategy defends with guardrails. In the first retirement year the portfolio pays, it is that year's spending less Social Security, over the balance as the year starts.";

/** The name of the first retirement year's spending under the active strategy: the
 *  Simulation's tile. */
export const FIRST_YEAR_SPENDING_LABEL = "First-year spending";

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
