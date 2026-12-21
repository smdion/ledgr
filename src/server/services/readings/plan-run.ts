/** What a reading weighs for one plan input: the Projection at fixed returns with the settings
 *  it ran on, the Simulation's cached run, and the saved plan's input when none is sent. */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import {
  projectionSettings,
  returnRateSummary,
} from "@/server/services/projection/projection-metadata";
import { projectionResultFor } from "@/server/services/projection/projection-result";
import { projectionWarnings } from "@/server/services/projection/compute-projection";
import { snapshotPickRunNotes } from "@/server/services/profiles/active-profile-notes";
import { savedPlanInput } from "./saved-plan-input";
import {
  peekPortfolioRun,
  runStateOf,
  type PortfolioRunInput,
} from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The Projection at fixed returns for `input`, with its settings and people, or why it
 *  isn't set up. */
async function runBaseline(ctx: Ctx, input: PortfolioRunInput) {
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  const notes = snapshotPickRunNotes(data);
  if (!payload) return { result: null, notes };
  if (payload.notConfigured)
    return { result: null, notes, notConfigured: payload.notConfigured };
  const engineInput = await prepareEngineInput(ctx, payload, input);
  const result = await projectionResultFor(ctx, engineInput);
  return {
    notes,
    warnings: projectionWarnings(payload, result.warnings),
    result,
    settings: projectionSettings(payload),
    perPersonSettings: payload.perPersonSettings,
    returnRates: returnRateSummary(
      payload.relevantReturnRates,
      payload.age,
      payload.planWithdrawalsStartAge,
    ),
  };
}

/** The Simulation's cached run for `input`, its run time and state, and the inputs it runs on
 *  (present whenever it is set up, run or not); never starts a run. */
async function peekRun(ctx: Ctx, input: PortfolioRunInput) {
  const peek = await peekPortfolioRun(ctx, input);
  const run = {
    result: peek.result,
    inputs: peek.simulationInputs ?? null,
    computedAt: peek.simulationInputs?.computedAt ?? null,
    ...(peek.notConfigured && { notConfigured: peek.notConfigured }),
  };
  const preset = peek.simulationInputs?.preset ?? DEFAULT_SIMULATION.preset;
  return { ...run, state: runStateOf(run, preset) };
}

/** The saved plan's input, at the trial count and tax mode a page sends by default; no preset
 *  reads the saved one. */
async function savedRunInput(ctx: Ctx): Promise<PortfolioRunInput> {
  return {
    ...(await savedPlanInput(ctx.db)),
    numTrials: DEFAULT_SIMULATION.numTrials,
    taxMode: DEFAULT_SIMULATION.taxMode,
  };
}

/** Both runs for `sent`, or for the saved plan when none is sent. A page's readings in one
 *  request share them, so the engine runs once and the peek reads the cache once. */
export async function planRuns(ctx: Ctx, sent?: PortfolioRunInput) {
  const input = sent ?? (await savedRunInput(ctx));
  const build = async () => {
    const [baseline, peek] = await Promise.all([
      runBaseline(ctx, input),
      peekRun(ctx, input),
    ]);
    return { baseline, peek };
  };
  if (ctx.db !== ctx.scope.db) return build();
  return ctx.scope.share(`plan-runs:${JSON.stringify(input)}`, build);
}
