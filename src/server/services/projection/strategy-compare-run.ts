import { COMPARISON_SEED, DEFAULT_SIMULATION } from "@/lib/constants";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import { runMonteCarloOffThread } from "@/server/services/simulation/monte-carlo-worker-client";
import type { GrowthModel } from "@/server/services/simulation/growth-model";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";
import { simulationRun } from "@/server/services/simulation/simulation-run";

/** What the strategy comparison and analysis both take: the page's plan. The glide path and
 *  growth are the profile's own. */
export type StrategyScope = {
  selection?: ProfileSelection;
  snapshotId?: number;
};

/** What the saved Trials and Tax Mode are read from: the request's settings and the plan's Simple
 *  tax parts. */
export type ComparisonRun = Pick<
  Parameters<typeof simulationRun>[1],
  "simpleTaxMode"
> & { data: Parameters<typeof simulationRun>[0] };

/** A plan's engine input in the saved Tax Mode, and the run as the response reports it: the mode
 *  the comparison's fixed trials run in. The comparison's card and the analysis's note name it. */
export function comparisonRunOn(
  run: ComparisonRun,
  planInput: MonteCarloInput["engineInput"],
) {
  const { taxMode, engineInput } = simulationRun(run.data, run, planInput);
  return { engineInput, run: { taxMode } };
}

/** A strategy's compared run under one growth model: the comparison's trials and seed, and the
 *  saved Tax Mode, behind the page's own Simulation. */
export function compareSimulation(
  run: ComparisonRun,
  planInput: MonteCarloInput["engineInput"],
  growthModel: GrowthModel,
  signal: AbortSignal | undefined,
) {
  const simulation = simulationInputsOf(growthModel);
  const { engineInput } = comparisonRunOn(run, planInput);
  return runMonteCarloOffThread(
    {
      engineInput,
      numTrials: DEFAULT_SIMULATION.comparisonTrials,
      seed: COMPARISON_SEED,
      assetClasses: simulation.mcAssetClasses,
      correlations: simulation.mcCorrelations,
      glidePath: simulation.mcGlidePath,
      inflationRisk: simulation.effectiveInflationRisk,
      returnClampMin: simulation.preset.returnClampMin,
      returnClampMax: simulation.preset.returnClampMax,
      centreRates: simulation.centreRatesFor(engineInput),
    },
    { priority: "comparison", signal },
  );
}
