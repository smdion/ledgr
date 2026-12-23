// The name of year 1's withdrawal, and the withdrawal reading's words.

/** The plan's first year of withdrawals: the Retirement timeline, the printed report and the
 *  plan settings reading. */
export const WITHDRAWALS_START_LABEL = "Withdrawals start";

/** The one name of year 1's withdrawal from retirement accounts: the Dashboard row, Compare
 *  Plans, the Coast FIRE card and the chat's readings all read it. */
export const FIRST_YEAR_WITHDRAWAL_LABEL = "First-year withdrawal";

/** What year 1's withdrawal is, for every help text that says it: the amount the plan sets, not
 *  each way the engine sizes it (year-need.ts). One clause, so a caller can append to it. */
export const FIRST_YEAR_WITHDRAWAL_BASIS =
  "that year's spending less Social Security, plus the tax when the plan grosses up for taxes, or the amount your strategy sets from your balance when Social Security comes on top of it";

/** What year 1's withdrawal is, in plain words. */
export const FIRST_YEAR_WITHDRAWAL_TIP = `Your first retirement year's withdrawal from retirement accounts, in today's dollars: ${FIRST_YEAR_WITHDRAWAL_BASIS}. It is not a safe-withdrawal rate, and it shows even when the plan fails. Later years can differ.`;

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
export const SIMULATED_SPENDING_LABEL = `Simulated ${FIRST_YEAR_WITHDRAWAL_LABEL.toLowerCase()} (median)`;

/** Why the withdrawal figures are missing. */
export const WITHDRAWAL_ABSENT = {
  noSpendingYear: "No year of the plan spends from retirement money.",
} as const;
