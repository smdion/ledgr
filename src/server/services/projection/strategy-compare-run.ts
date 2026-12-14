import type { SimulationPresetKey } from "@/lib/constants";
import { COMPARISON_SEED } from "@/lib/constants";
import {
  DEFAULT_RETURN_CENTRE,
  type SimulationReturnCentre,
} from "@/lib/constants/simulation-return-centre";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";
import { runMonteCarloOffThread } from "@/server/services/simulation/monte-carlo-worker-client";
import type { buildSimulationInputs } from "@/server/services/simulation/mc-inputs";

/** What the strategy comparison and analysis both take: the page's Simulation choices and plan. */
export type StrategyScope = {
  preset?: SimulationPresetKey;
  returnCentre?: SimulationReturnCentre;
  selection?: ProfileSelection;
  snapshotId?: number;
};

/** The comparison and the analysis centre on the household's table unless the page asks otherwise. */
export const isCentred = (choice: SimulationReturnCentre | undefined) =>
  (choice ?? DEFAULT_RETURN_CENTRE) === "table";

/** A strategy's compared run: 200 trials on the comparison seed, behind the page's own Simulation. */
export const compareSimulation = (
  engineInput: MonteCarloInput["engineInput"],
  simulation: Awaited<ReturnType<typeof buildSimulationInputs>>,
  centred: boolean,
  signal: AbortSignal | undefined,
) =>
  runMonteCarloOffThread(
    {
      engineInput,
      numTrials: 200,
      seed: COMPARISON_SEED,
      assetClasses: simulation.mcAssetClasses,
      correlations: simulation.mcCorrelations,
      glidePath: simulation.mcGlidePath,
      inflationRisk: simulation.effectiveInflationRisk,
      returnClampMin: simulation.preset!.returnClampMin,
      returnClampMax: simulation.preset!.returnClampMax,
      centreOnReturnRates: centred,
    },
    { priority: "comparison", signal },
  );
