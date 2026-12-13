// The withdrawal reading's words.

/** The name of the median of the Simulation's year 1 withdrawals: the report and the chat
 *  both read it. */
export const SIMULATED_SPENDING_LABEL =
  "Simulated sustainable withdrawal (median, before tax)";

/** Why a withdrawal figure is missing. */
export const WITHDRAWAL_ABSENT = {
  notRun:
    "No Simulation has run for today's saved settings. The Retirement page's Run button runs it.",
  noSpendingYear: "No year of the plan spends from retirement money.",
} as const;
