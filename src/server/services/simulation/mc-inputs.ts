import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { Db } from "@/lib/db";
import { loadGrowthModel, type GrowthModel } from "./growth-model";
import { presetOf } from "./simulation-preset";

/**
 * The Simulation's inputs (asset classes, correlations, glide path, inflation risk) under one
 * profile's growth model: its mix and the household-wide set (classes with saved changes,
 * correlations, spread, clamp).
 */
export function simulationInputsOf(model: GrowthModel) {
  return {
    mcAssetClasses: model.assetClasses,
    mcCorrelations: model.correlations,
    mcGlidePath: model.mix,
    effectiveInflationRisk: model.inflationRisk,
    preset: presetOf(model),
    /** Why these inputs can't run a Simulation, or null when they can. */
    notConfigured: model.notConfigured,
    /** The saved inflation spread; null if none saved. */
    savedInflationOverrides: model.savedInflationOverrides,
  };
}

/** The inputs under a glide path shown by its key (Moderate when none), on the return table. */
export async function buildSimulationInputs(db: Db, key?: GlidePathKey) {
  return simulationInputsOf(await loadGrowthModel(db, null, key ?? "default"));
}
