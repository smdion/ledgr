/**
 * Proof for the strategy behavior fields: `spendingRule` answers as the flags
 * it replaced, for every configured strategy.
 */
import { describe, it, expect } from "vitest";
import {
  WITHDRAWAL_STRATEGY_VALUES,
  getStrategyMeta,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import { seedsFromBudget } from "@/lib/pure/retirement/strategy-spending";

/** The flags `spendingRule` replaced, as each strategy set them: income source, used the
 *  withdrawal rate, used the raise, tracked an anchor rate, started its rule at the RMD age. */
const OLD_FLAGS: Record<
  WithdrawalStrategyType,
  [string, boolean, boolean, boolean, boolean]
> = {
  fixed: ["budget", true, true, false, false],
  forgo_inflation_after_loss: ["budget", true, true, false, false],
  rmd_spending: ["formula", false, false, false, true],
  guyton_klinger: ["rate", true, true, true, false],
  spending_decline: ["budget", true, false, false, false],
  constant_percentage: ["rate", false, false, false, false],
  endowment: ["rate", false, false, false, false],
  vanguard_dynamic: ["rate", false, false, false, false],
  vpw: ["formula", false, false, false, false],
};

describe("strategy behavior fields match the checks they replaced", () => {
  it.each(WITHDRAWAL_STRATEGY_VALUES)("spendingRule flags for %j", (key) => {
    const rule = getStrategyMeta(key).spendingRule;
    const incomeSource =
      rule.yearOne === "formula" || rule.yearOne === "budget"
        ? rule.yearOne
        : "rate";
    expect([
      incomeSource,
      seedsFromBudget(rule),
      rule.laterYears === "raise",
      rule.yearOne === "budget_anchor",
      rule.budgetUntil === "rmd_age",
    ]).toEqual(OLD_FLAGS[key]);
  });
});
