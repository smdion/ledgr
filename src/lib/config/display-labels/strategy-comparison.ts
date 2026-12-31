// The Withdrawal Strategy Comparison's words, some of them shared by its table and the chat's reading.

/** What the comparison holds equal: every row takes one plan and one seed; only the strategy
 *  differs, with the household's settings for its own and each other's defaults. The Social
 *  Security choice is the household's for every row, as it is after a change of strategy. */
export const STRATEGY_COMPARISON_HELD_EQUAL =
  "Every strategy runs the same plan on the same returns. Only the withdrawal strategy changes: yours keeps your settings, the others use their defaults and your Social Security choice.";

/** The page's words while the comparison runs: a Simulation per strategy, kept once it has run. */
export const STRATEGY_COMPARISON_RUNNING =
  "Running the Simulation for each strategy. The first time can take a few minutes.";

/** Why a strategy falls short, as the comparison's Falls Short hover writes it. */
export const FALLS_SHORT_REASONS = {
  depleted: "Retirement money runs out",
  shortfall: "Spending can't be fully funded",
} as const;

/** The chat's answer when no comparison is cached for the plan: it never runs one. */
export const STRATEGY_COMPARISON_NOT_RUN =
  "The strategy comparison hasn't run for today's saved settings and the latest snapshot; the Retirement page's Strategy Comparison tab runs it";
