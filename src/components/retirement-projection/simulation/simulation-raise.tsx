import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  RAISE_WORDS,
  spendingRaiseHelp,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { AssumptionRow } from "./assumption-row";

type RaiseInputs = {
  withdrawalStrategy: string;
  inflationRate: number;
  spendingRaiseRate: number;
  /** Whether a raise is set; with none, spending follows inflation. */
  spendingRaiseSet: boolean;
};

/** The Simulation's spending raise as its screens show it, for every strategy (it grows the
 *  Retirement budget): null when none is set, so spending follows inflation. */
export function simulationSpendingRaise(inputs: RaiseInputs): number | null {
  return inputs.spendingRaiseSet ? inputs.spendingRaiseRate : null;
}

/** That raise in words. */
export const simulationRaiseText = (inputs: RaiseInputs) =>
  spendingRaiseText(simulationSpendingRaise(inputs));

/** The run's inflation spread, or undefined when inflation doesn't vary. */
export const simulationSpread = (inputs: {
  inflationRisk: { stdDev: number };
}) =>
  inputs.inflationRisk.stdDev > 0 ? inputs.inflationRisk.stdDev : undefined;

/** The Assumptions panel's spending raise row, beside inflation. */
export function SpendingRaiseRow({
  inputs,
}: {
  inputs: RaiseInputs & { inflationRisk: { stdDev: number } };
}) {
  const strategy = runningStrategyConfig(inputs.withdrawalStrategy);
  return (
    <AssumptionRow
      label={RAISE_WORDS.spending}
      value={spendingRaiseText(simulationSpendingRaise(inputs), {
        simulationSpread: simulationSpread(inputs),
      })}
      tip={spendingRaiseHelp(
        inputs.inflationRate,
        strategy.label,
        retirementBudgetUse(strategy.spendingRule),
      )}
    />
  );
}
