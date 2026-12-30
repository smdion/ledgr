import type { Db } from "@/lib/db";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type {
  MonteCarloInput,
  MonteCarloResult,
} from "@/lib/pure/simulation/monte-carlo.types";
import { runMonteCarloOffThread } from "@/server/services/simulation/monte-carlo-worker-client";
import type { GrowthModel } from "@/server/services/simulation/growth-model";
import { simulationInputOf } from "@/server/services/simulation/mc-inputs";
import { sharedSimulation } from "@/server/services/simulation/shared-simulation-run";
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

/** A plan's engine input in the saved Tax Mode, and the run as the response reports it: the saved
 *  Trials and Tax Mode, which the comparison's card and the analysis's note name. */
export function comparisonRunOn(
  run: ComparisonRun,
  planInput: MonteCarloInput["engineInput"],
) {
  const { numTrials, taxMode, engineInput } = simulationRun(
    run.data,
    run,
    planInput,
  );
  return { engineInput, run: { numTrials, taxMode } };
}

/** One compared plan's Simulation, at the saved Trials and Tax Mode under one growth model. The
 *  household's own plan (`isOwnPlan`) is the page's Simulation, so its rate is one run wherever it
 *  shows; every other plan runs behind the page's. */
export async function compareSimulation(
  ctx: { db: Db; signal?: AbortSignal },
  run: ComparisonRun,
  planInput: MonteCarloInput["engineInput"],
  growthModel: GrowthModel,
  { isOwnPlan }: { isOwnPlan: boolean },
): Promise<MonteCarloResult> {
  const compared = comparisonRunOn(run, planInput);
  const input = simulationInputOf(growthModel, {
    engineInput: compared.engineInput,
    numTrials: compared.run.numTrials,
  });
  if (isOwnPlan) return (await sharedSimulation(ctx, input)).result;
  return runMonteCarloOffThread(input, {
    priority: "comparison",
    signal: ctx.signal,
  });
}
