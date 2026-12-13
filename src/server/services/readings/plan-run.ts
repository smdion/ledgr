/** The runs a reading weighs for one plan input: the Projection at fixed returns, and the
 *  saved plan's input when the caller sends none. */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { projectionResultFor } from "@/server/services/projection/projection-result";
import { savedPlanInput } from "./saved-plan-input";
import { peekPortfolioRun, type PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The Projection at fixed returns for `input`, or why it isn't set up. */
export async function runBaseline(ctx: Ctx, input: PortfolioRunInput) {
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
export async function savedRunInput(ctx: Ctx): Promise<PortfolioRunInput> {
  return {
    ...(await savedPlanInput(ctx.db)),
    numTrials: DEFAULT_SIMULATION.numTrials,
    taxMode: DEFAULT_SIMULATION.taxMode,
  };
}
