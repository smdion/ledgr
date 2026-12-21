/** The Simulation input every Coast FIRE run starts from, for the age search (coast-fire.ts) and
 *  the age check (coast-fire-probe.ts) alike: their runs at one age are one cached run. */
import type { Db } from "@/lib/db";
import { COMPARISON_SEED } from "@/lib/constants";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import type { SimulationNotConfigured } from "@/lib/pure/simulation/not-configured";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";
import { simulationRun } from "@/server/services/simulation/simulation-run";
import { simulationStockShareByAge } from "@/server/services/simulation/simulation-stock-share";
import type { prepareProjectionRun } from "./projection-run";

type Run = Awaited<ReturnType<typeof prepareProjectionRun>>;

/** The profile's glide path and the household's figures, at the saved Trials and Tax Mode, on
 *  the comparison seed; or why the Simulation can't run. */
export async function coastFireRunBase(
  db: Db,
  {
    data,
    payload,
  }: { data: Run["data"]; payload: NonNullable<Run["payload"]> },
  planInput: ProjectionInput,
): Promise<
  { base: MonteCarloInput } | { notConfigured: SimulationNotConfigured }
> {
  const simulation = simulationInputsOf(payload.growthModel);
  if (simulation.notConfigured)
    return { notConfigured: simulation.notConfigured };
  const { numTrials, engineInput } = simulationRun(data, payload, planInput);
  // VPW sizes by the stock share of the glide path the trials use.
  const stockShareByAge = await simulationStockShareByAge(
    db,
    engineInput,
    simulation.mcGlidePath,
  );
  return {
    base: {
      engineInput: { ...engineInput, stockShareByAge },
      numTrials,
      seed: COMPARISON_SEED,
      assetClasses: simulation.mcAssetClasses,
      returnClampMin: simulation.preset.returnClampMin,
      returnClampMax: simulation.preset.returnClampMax,
      correlations: simulation.mcCorrelations,
      glidePath: simulation.mcGlidePath,
      inflationRisk: simulation.effectiveInflationRisk,
      centreRates: simulation.centreRatesFor(engineInput),
    },
  };
}
