// The Withdrawal Strategy Comparison's words that its table and the chat's reading share.

/** Why a strategy falls short, as the comparison's Falls Short hover writes it. */
export const FALLS_SHORT_REASONS = {
  depleted: "Retirement money runs out",
  penaltyGap: "Money locked by early-withdrawal penalties",
  shortfall: "Spending can't be fully funded",
} as const;

/** The chat's answer when no comparison is cached for the plan: it never runs one. */
export const STRATEGY_COMPARISON_NOT_RUN =
  "The strategy comparison hasn't run for today's saved settings and the latest snapshot; the Retirement page's Strategy Comparison tab runs it";
