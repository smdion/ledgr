// The withdrawal strategies' names and the stored key's fallback, apart from the strategies'
// config so the Dashboard doesn't bundle every strategy's settings and guide.

/** Each strategy's part that a name needs; WITHDRAWAL_STRATEGY_CONFIG spreads it into its entry. */
export const WITHDRAWAL_STRATEGY_NAMES = {
  fixed: { label: "Fixed", noSpendingRule: true },
  forgo_inflation_after_loss: { label: "Forgo Inflation After Loss" },
  rmd_spending: { label: "Required Withdrawal Spending (RMD)" },
  guyton_klinger: { label: "Guardrails (Guyton-Klinger)" },
  spending_decline: { label: "Spending Decline" },
  constant_percentage: { label: "Constant Percentage" },
  endowment: { label: "Endowment" },
  vanguard_dynamic: { label: "Vanguard Dynamic (Floor & Ceiling)" },
  vpw: { label: "Variable Percentage (VPW)" },
} as const satisfies Record<string, WithdrawalStrategyName>;

export type WithdrawalStrategyName = {
  /** Display name for UI dropdown. */
  label: string;
  /** No yearly rule: spending is the budget grown by the raise, and the engine runs none. */
  noSpendingRule?: true;
};

export type WithdrawalStrategyType = keyof typeof WITHDRAWAL_STRATEGY_NAMES;

/** Whether a stored key names a current strategy. Only own keys match, so "constructor" or
 *  "toString" finds nothing. */
export function isStrategyKey(key: string): key is WithdrawalStrategyType {
  return Object.hasOwn(WITHDRAWAL_STRATEGY_NAMES, key);
}

/** What a stored key no current strategy has runs as: the column's default
 *  (docs/FALLBACKS.md, "Stored strategy key"). */
export const STRATEGY_IF_UNKNOWN = "fixed" satisfies WithdrawalStrategyType;

/** The strategy a stored key runs as: its own, or Fixed. */
export function runningStrategyKey(key: string): WithdrawalStrategyType {
  return isStrategyKey(key) ? key : STRATEGY_IF_UNKNOWN;
}

/** The name of the strategy a stored key runs as, without its config. */
export function runningStrategyName(key: string): WithdrawalStrategyName {
  return WITHDRAWAL_STRATEGY_NAMES[runningStrategyKey(key)];
}
