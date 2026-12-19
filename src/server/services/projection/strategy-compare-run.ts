import { COMPARISON_SEED } from "@/lib/constants";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import { runMonteCarloOffThread } from "@/server/services/simulation/monte-carlo-worker-client";
import type { GrowthModel } from "@/server/services/simulation/growth-model";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";

/** What the strategy comparison and analysis both take: the page's plan. The glide path and
 *  growth are the profile's own. */
export type StrategyScope = {
  selection?: ProfileSelection;
  snapshotId?: number;
};

/** A strategy's compared run under one growth model: 200 trials on the comparison seed, behind the
 *  page's own Simulation. */
export function compareSimulation(
  engineInput: MonteCarloInput["engineInput"],
  growthModel: GrowthModel,
  signal: AbortSignal | undefined,
) {
  const simulation = simulationInputsOf(growthModel);
  return runMonteCarloOffThread(
    {
      engineInput,
      numTrials: 200,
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
