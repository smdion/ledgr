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
