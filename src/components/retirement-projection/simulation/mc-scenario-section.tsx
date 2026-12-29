import type { SimulationInputs } from "./mc-simulation-types";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { AssumptionRow } from "./assumption-row";
import {
  InflationRiskRow,
  RetirementBudgetRow,
  strategyRows,
} from "./mc-scenario-inputs";
import type { Dispatch, SetStateAction } from "react";
import { SpendingRaiseRow } from "./simulation-raise";
import { ScenarioYears } from "./scenario-years";
import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";
import { blendedReturnRow } from "@/lib/config/display-labels/simulation";
import { YOUR_INFLATION_ROW } from "@/lib/config/display-labels/simulation";

export type ScenarioInputsProps = {
  draftInflationStdDev: string;
  editingInflation: boolean;
  /** The run's first year and age; none for a run with no years. */
  firstBand: { year: number; age: number } | undefined;
  inputs: SimulationInputs;
  numTrials: number;
  people: readonly PlanPerson[];
  onInflationRiskChange: ((stdDev: number) => void) | undefined;
  setDraftInflationStdDev: Dispatch<SetStateAction<string>>;
  setEditingInflation: Dispatch<SetStateAction<boolean>>;
};

export function ScenarioInputs({
  firstBand,
  inputs,
  numTrials,
  people,
  ...inflationRiskEdit
}: ScenarioInputsProps) {
  const year = (age: number) =>
    firstBand && planYear(yearOfPlanAge(firstBand, age), people);
  return (
    <div>
      <div className="text-label text-muted mb-1 font-medium">
        Scenario Inputs
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs md:grid-cols-4">
        <ScenarioYears year={year} inputs={inputs} />
        <AssumptionRow
          label="Trials"
          value={numTrials.toLocaleString()}
          tip="Number of simulated market futures. More trials give steadier results but run slower."
        />
        <AssumptionRow
          label="Starting Balance"
          value={formatCurrency(inputs.startingBalance)}
          tip="Your retirement money today: the balance the Simulation starts from. Portfolio money isn't counted."
        />
        <AssumptionRow
          label="Income (Salary + Bonus)"
          value={formatCurrency(inputs.salary)}
        />
        <AssumptionRow
          label="Base-Year Contributions"
          value={formatCurrency(inputs.annualContributions)}
        />
        <AssumptionRow
          label="Budget (working years)"
          value={formatCurrency(inputs.annualExpenses)}
          highlight={inputs.accumulationExpenseOverride != null}
        />
        <RetirementBudgetRow inputs={inputs} />
        <AssumptionRow
          {...YOUR_INFLATION_ROW}
          value={formatPercent(inputs.inflationRate, 1)}
        />
        <InflationRiskRow inputs={inputs} {...inflationRiskEdit} />
        <SpendingRaiseRow inputs={inputs} />
        <AssumptionRow
          {...blendedReturnRow(inputs)}
          value={formatPercent(inputs.blendedReturn, 1)}
        />
        <AssumptionRow
          label="Blended Swings"
          value={formatPercent(inputs.blendedVol, 1)}
          tip="Standard deviation of the mix's yearly return, counting how the asset classes move together. Higher = wider range of outcomes. Typical range: 8-19% (diversified to all-equity)."
        />
        {strategyRows(inputs)}
      </div>
    </div>
  );
}
