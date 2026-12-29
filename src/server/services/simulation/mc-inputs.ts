import { SIMULATION_SEED } from "@/lib/constants";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import type { GrowthModel } from "./growth-model";
import { centreRatesFor } from "./simulation-centre";
import { presetOf } from "./simulation-preset";

/**
 * The Simulation's inputs under one profile's growth model: its mix, what a run centres on, and
 * the household-wide set (classes with saved changes, correlations, spread, clamp).
 */
export function simulationInputsOf(model: GrowthModel) {
  return {
    mcAssetClasses: model.assetClasses,
    mcCorrelations: model.correlations,
    mcGlidePath: model.mix,
    effectiveInflationRisk: model.inflationRisk,
    preset: presetOf(model),
    centreRatesFor: centreRatesFor(model),
    /** Why these inputs can't run a Simulation, or null when they can. */
    notConfigured: model.notConfigured,
  };
}

/**
 * One plan's Simulation input. The page's run, the strategy comparison and Coast FIRE all build it
 * here, so one plan is one input and one cached run wherever its rate shows. `sent` holds what a
 * request may send in place of the household's own.
 */
export function simulationInputOf(
  model: GrowthModel,
  {
    engineInput,
    numTrials,
  }: Pick<MonteCarloInput, "engineInput" | "numTrials">,
  sent: Partial<
    Pick<MonteCarloInput, "seed" | "assetClasses" | "inflationRisk">
  > = {},
): MonteCarloInput {
  return {
    engineInput,
    numTrials,
    seed: sent.seed ?? SIMULATION_SEED,
    assetClasses: sent.assetClasses ?? model.assetClasses,
    correlations: model.correlations,
    glidePath: model.mix,
    inflationRisk: sent.inflationRisk ?? model.inflationRisk,
    returnClampMin: model.returnClampMin,
    returnClampMax: model.returnClampMax,
    centreRates: centreRatesFor(model)(engineInput),
  };
}
