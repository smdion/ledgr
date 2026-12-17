import type { SimulationInputs } from "./mc-simulation-types";
import { anchorRateRow } from "@/lib/config/display-labels/simulation";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { BUDGET_USE_WORDS, rateTipFor } from "@/lib/config/display-labels";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { rateNumberToStore } from "@/lib/utils/match-rate";
import { AssumptionRow } from "./assumption-row";
import type { Dispatch, SetStateAction } from "react";

export function withdrawalRateRows(inputs: SimulationInputs) {
  const cfg = runningStrategyConfig(inputs.withdrawalStrategy);
  const isDynamic = !cfg.noSpendingRule;
  return (
    <>
      <AssumptionRow
        label={isDynamic ? "Initial Withdrawal Rate" : "Withdrawal Rate"}
        {...(inputs.gkAnchorRange
          ? anchorRateRow(inputs.gkAnchorRange)
          : {
              value: formatPercent(inputs.withdrawalRate, 1),
              tip: rateTipFor(cfg.label, cfg.spendingRule),
            })}
      />
      {isDynamic && (
        <AssumptionRow
          label="Spending Strategy"
          value={cfg.label}
          tip={`${cfg.label}: ${cfg.description}. See Strategy Params for this strategy's own parameters — not the rate above.`}
          highlight
        />
      )}
      {inputs.decumulationExpenseOverride != null && (
        <AssumptionRow
          label={
            isDynamic ? "Year-1 Retirement Expenses" : "Retirement Expenses"
          }
          value={`${formatCurrency(inputs.decumulationExpenseOverride)}/yr`}
          tip={`Your Retirement budget, set as an amount. ${cfg.label} ${BUDGET_USE_WORDS[retirementBudgetUse(cfg.spendingRule)]}.`}
          highlight
        />
      )}
    </>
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
            value={`${formatPercent(inputs.inflationRate, 1)} \u00B1 ${formatPercent(inputs.inflationRisk.stdDev, 1)}`}
            tip={`Your inflation rate, varied in each trial by this standard deviation a year; your Spending raise (${formatPercent(inputs.spendingRaiseRate, 1)}, in dollars) moves with it. Set the rates themselves in your retirement settings — here you set only the spread. Each trial runs at its own average, and its today's dollars use its own inflation. Typical spread: about 1%.`}
          />
          {onInflationRiskChange && (
            <button
              type="button"
              onClick={() => {
                setDraftInflationStdDev(
                  (inputs.inflationRisk.stdDev * 100).toFixed(1),
                );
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
