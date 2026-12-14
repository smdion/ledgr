/** How far a Simulation run's spending fell below the Retirement budget: each run's deepest cut,
 *  and the median of those cuts in the runs that cut deepest. */
import { yearRatio } from "./stability-reading";

/** The runs that cut deepest are this fraction of all runs: 1 in WORST_RUNS_ONE_IN. */
const WORST_RUNS_ONE_IN = 10;

/** A run's deepest cut: 1 less its lowest yearly ratio of the strategy's spending to the
 *  Retirement budget, as a share of the budget; 0 when spending never fell below. A year whose
 *  need went materially unmet reads a ratio of 0, as the plan judge fails it (`yearRatio`). */
export function deepestCut(
  years: readonly {
    spending: number;
    budget: number;
    row: { unmetNeedMaterial?: boolean };
  }[],
): number {
  const ratios = years.map((y) =>
    yearRatio(y.spending, y.budget, y.row.unmetNeedMaterial === true),
  );
  return Math.max(0, 1 - Math.min(1, ...ratios));
}

/** The median of the runs' deepest cuts among the tenth of runs that cut deepest (at least one
 *  run, rounded up); null with no run that spends. */
export function worstRunsDeepestCut(cuts: readonly number[]): number | null {
  if (cuts.length === 0) return null;
  const deepestFirst = [...cuts].sort((a, b) => b - a);
  const count = Math.max(1, Math.ceil(cuts.length / WORST_RUNS_ONE_IN));
  const middle = (count - 1) / 2;
  return (
    (deepestFirst[Math.floor(middle)]! + deepestFirst[Math.ceil(middle)]!) / 2
  );
}
