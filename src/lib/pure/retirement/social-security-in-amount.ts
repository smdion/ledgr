import {
  getStrategyDefaults,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import type { buildStrategyParams } from "./projection-settings";

/** The settings the comparison runs a strategy the plan doesn't use on: its defaults, with the
 *  household's one choice of whether Social Security comes out of the strategy's amount. */
export function comparedStrategyParams(
  strategy: WithdrawalStrategyType,
  saved: ReturnType<typeof buildStrategyParams>,
): Record<string, number | boolean> {
  const defaults: Record<string, number | boolean> =
    getStrategyDefaults(strategy);
  const choice = saved[strategy]?.ssInAmount;
  return choice === undefined ? defaults : { ...defaults, ssInAmount: choice };
}
