import { getStrategyMeta } from "./withdrawal-strategies";
import { isStrategyKey, runningStrategyKey } from "./withdrawal-strategy-names";

export {
  STRATEGY_IF_UNKNOWN,
  runningStrategyKey,
} from "./withdrawal-strategy-names";

/** A withdrawal strategy's config by its stored key. `withdrawal_strategy`
 *  is a stored varchar, so the key may name no current strategy: undefined
 *  then. */
export function storedStrategyConfig(
  key: string,
): ReturnType<typeof getStrategyMeta> | undefined {
  return isStrategyKey(key) ? getStrategyMeta(key) : undefined;
}

/** The config of the strategy a stored key runs as: its own, or Fixed's. */
export function runningStrategyConfig(
  key: string,
): ReturnType<typeof getStrategyMeta> {
  return getStrategyMeta(runningStrategyKey(key));
}
