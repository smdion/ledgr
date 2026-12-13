import type { SimulationInputs } from "./mc-simulation-types";
import { AssumptionRow } from "./assumption-row";
import type { PlanYear } from "@/lib/utils/plan-year";

/** When the Simulation's withdrawals start and its last year, each with every person's age on
 *  hover; "—" for a run with no years. */
export function ScenarioYears({
  year,
  inputs,
}: {
  /** A plan age's year; none for a run with no years. */
  year: (age: number) => PlanYear | undefined;
  inputs: SimulationInputs;
}) {
  const row = (age: number) => {
    const at = year(age);
    return { value: at ? String(at.year) : "—", tip: at?.label };
  };
  return (
    <>
      <AssumptionRow label="Withdrawals Start" {...row(inputs.retirementAge)} />
      <AssumptionRow label="Projection Through" {...row(inputs.endAge)} />
    </>
  );
}
