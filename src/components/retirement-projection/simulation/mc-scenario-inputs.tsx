import type { SimulationInputs } from "./mc-simulation-types";
import { anchorRateRow } from "@/lib/config/display-labels/simulation";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { strategyBudgetUse } from "@/lib/config/display-labels";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { rateNumberToStore } from "@/lib/utils/match-rate";
import { AssumptionRow } from "./assumption-row";
import { simulationRaiseText } from "./simulation-raise";
import type { Dispatch, SetStateAction } from "react";

export function strategyRows(inputs: SimulationInputs) {
  const cfg = runningStrategyConfig(inputs.withdrawalStrategy);
  return (
    <>
      {inputs.gkAnchorRange && (
        <AssumptionRow {...anchorRateRow(inputs.gkAnchorRange)} />
      )}
      {!cfg.noSpendingRule && (
        <AssumptionRow
          label="Spending Strategy"
          value={cfg.label}
          tip={`${cfg.label}: ${cfg.description}. Its settings are on Profiles → Retirement.`}
          highlight
        />
      )}
    </>
  );
}

/** A year's Retirement budget, and what the strategy does with it. */
export function RetirementBudgetRow({ inputs }: { inputs: SimulationInputs }) {
  const cfg = runningStrategyConfig(inputs.withdrawalStrategy);
  return (
    <AssumptionRow
      label="Retirement budget"
      value={formatCurrency(inputs.retirementBudget)}
      highlight={inputs.decumulationExpenseOverride != null}
      tip={`What you plan to spend a year in retirement, in today's dollars. ${strategyBudgetUse(cfg.label, retirementBudgetUse(cfg.spendingRule))}.`}
    />
  );
}

export type InflationRiskRowProps = {
  draftInflationStdDev: string;
  editingInflation: boolean;
  inputs: SimulationInputs;
  onInflationRiskChange: ((stdDev: number) => void) | undefined;
  setDraftInflationStdDev: Dispatch<SetStateAction<string>>;
  setEditingInflation: Dispatch<SetStateAction<boolean>>;
};

export function InflationRiskRow({
  draftInflationStdDev,
  editingInflation,
  inputs,
  onInflationRiskChange,
  setDraftInflationStdDev,
  setEditingInflation,
}: InflationRiskRowProps) {
  const spread = inputs.inflationRisk.stdDev;
  return (
    <>
      {editingInflation ? (
        <div className="col-span-1 flex items-center gap-1">
          <span className="text-caption text-muted whitespace-nowrap">
            Stoch. Inflation
          </span>
          <span className="text-caption text-muted tabular-nums">
            {formatPercent(inputs.inflationRate, 1)} ±
          </span>
          <input
            type="number"
            step="0.1"
            value={draftInflationStdDev}
            onChange={(e) => setDraftInflationStdDev(e.target.value)}
            className="text-caption w-12 rounded border px-0.5 py-0.5 text-center focus:border-blue-400 focus:outline-none"
          />
          <span className="text-faint text-caption">%</span>
          <button
            type="button"
            onClick={() => {
              onInflationRiskChange?.(
                rateNumberToStore(parseFloat(draftInflationStdDev)),
              );
              setEditingInflation(false);
            }}
            className="text-micro ml-0.5 text-blue-600 underline"
          >
            OK
          </button>
          <button
            type="button"
            onClick={() => setEditingInflation(false)}
            className="text-micro text-faint underline"
          >
            ✕
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <AssumptionRow
            label="Stochastic Inflation"
            value={`${formatPercent(inputs.inflationRate, 1)} \u00B1 ${formatPercent(spread, 1)}`}
            tip={`Your inflation rate, varied in each trial by this standard deviation a year. Your Spending raise moves with it: ${simulationRaiseText(inputs)}. Set the rates themselves on Profiles → Retirement.${onInflationRiskChange ? " Here you set only the spread." : ""} Each trial runs at its own average, and its today's dollars use its own inflation. Typical spread: about 1%.`}
          />
          {onInflationRiskChange && (
            <button
              type="button"
              onClick={() => {
                setDraftInflationStdDev((spread * 100).toFixed(1));
                setEditingInflation(true);
              }}
              className="text-micro text-blue-500 underline hover:text-blue-700"
            >
              edit
            </button>
          )}
        </div>
      )}
    </>
  );
}
