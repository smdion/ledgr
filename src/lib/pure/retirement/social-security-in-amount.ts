/** "Social Security comes out of this amount" is one choice, stored in a column per strategy: a
 *  save writes every column alike, so the choice outlives a change of strategy. */
import {
  getStrategyDefaults,
  strategyParamFields,
  WITHDRAWAL_STRATEGY_CONFIG,
  type StrategyParamField,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import { runningStrategyKey } from "@/lib/config/withdrawal-strategy-names";
import type { buildStrategyParams } from "./projection-settings";

type SwitchField = Extract<StrategyParamField, { key: "ssInAmount" }>;
type SwitchColumns = Record<SwitchField["column"], boolean | null>;

const isSwitch = (field: StrategyParamField): field is SwitchField =>
  field.key === "ssInAmount";

/** The switch columns a settings save writes. A value sent for any strategy goes to all of them. A
 *  change of strategy takes the running one's stored value along; a strategy with no switch has
 *  none to take, and the columns keep what they hold. */
export function socialSecurityInAmountToSave(
  sent: Partial<SwitchColumns> & { withdrawalStrategy?: string },
  stored: (SwitchColumns & { withdrawalStrategy: string }) | undefined,
): Partial<SwitchColumns> {
  const columns = strategyParamFields()
    .filter(isSwitch)
    .map((field) => field.column);
  const sentColumn = columns.find((column) => sent[column] !== undefined);
  const all = (value: boolean | null) =>
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- one entry per switch column
    Object.fromEntries(columns.map((c) => [c, value])) as SwitchColumns;
  if (sentColumn) return all(sent[sentColumn] ?? null);

  if (
    !stored ||
    sent.withdrawalStrategy === undefined ||
    sent.withdrawalStrategy === stored.withdrawalStrategy
  )
    return {};
  const running = runningStrategyKey(stored.withdrawalStrategy);
  const fields: readonly StrategyParamField[] =
    WITHDRAWAL_STRATEGY_CONFIG[running].paramFields;
  const field = fields.find(isSwitch);
  return field ? all(stored[field.column]) : {};
}

/** The settings the comparison runs a strategy the plan doesn't use on: its defaults, with the
 *  Social Security choice a change to it brings (`socialSecurityInAmountToSave`). */
export function comparedStrategyParams(
  strategy: WithdrawalStrategyType,
  running: WithdrawalStrategyType,
  saved: ReturnType<typeof buildStrategyParams>,
): Record<string, number | boolean> {
  const defaults: Record<string, number | boolean> =
    getStrategyDefaults(strategy);
  const choice = saved[running]?.ssInAmount ?? saved[strategy]?.ssInAmount;
  return "ssInAmount" in defaults && choice !== undefined
    ? { ...defaults, ssInAmount: choice }
    : defaults;
}
