import type { ProjectionState } from "./projection-table-types";

/** Why the Fixed-return plan and the Simulation differ, under the two results. Nothing while the
 *  Simulation has no run to show, or on a view with a run of its own. */
export function WhyResultsDiffer({
  viewSimulation: { run, inputs },
}: Pick<ProjectionState, "viewSimulation">) {
  if (!run || !inputs?.whyResultsDiffer) return null;
  return <p className="text-muted mt-2 text-xs">{inputs.whyResultsDiffer}</p>;
}
