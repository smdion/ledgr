/** A strategy's params as the engine runs them. */
import {
  getStrategyDefaults,
  type StrategyDefaults,
  type WithdrawalStrategyType,
} from "./withdrawal-strategies";

/** Each strategy's saved params, by param key (DecumulationDefaults.strategyParams). */
export type SavedStrategyParams = Partial<
  Record<WithdrawalStrategyType, Record<string, number | boolean>>
>;

/** A strategy's params: its config defaults, then any saved ones over them. */
export function runningStrategyParams<K extends WithdrawalStrategyType>(
  key: K,
  saved: SavedStrategyParams | undefined,
): StrategyDefaults<K> {
  const params = { ...getStrategyDefaults(key), ...saved?.[key] };
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- saved params are keyed by the same config fields (buildStrategyParams)
  return params as StrategyDefaults<K>;
}
