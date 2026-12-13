/**
 * The plan verdict reading's inputs: the fixed-return Projection and the portfolio Simulation's
 * cached run for one plan input. `planVerdictReadingOf` builds the reading the chat words.
 */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { projectionResultFor } from "@/server/services/projection/projection-result";
import { savedPlanInput } from "./saved-plan-input";
import { peekPortfolioRun, type PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The Projection at fixed returns for `input`, or why it isn't set up. */
async function runBaseline(ctx: Ctx, input: PortfolioRunInput) {
  const { payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  if (!payload) return { result: null };
  if (payload.notConfigured)
    return { result: null, notConfigured: payload.notConfigured };
  const engineInput = await prepareEngineInput(ctx.db, payload, input);
  return { result: await projectionResultFor(ctx.db, engineInput) };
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

/** The reading for `input`, or for the saved plan when none is sent. */
export async function planVerdictReading(ctx: Ctx, sent?: PortfolioRunInput) {
  const input = sent ?? (await savedRunInput(ctx));
  const [baseline, peek] = await Promise.all([
    runBaseline(ctx, input),
    peekPortfolioRun(ctx, input),
  ]);
  return planVerdictReadingOf(baseline, {
    result: peek.result,
    computedAt: peek.simulationInputs?.computedAt ?? null,
    ...(peek.notConfigured && { notConfigured: peek.notConfigured }),
  });
}
