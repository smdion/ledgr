/**
 * The Coast FIRE reading's inputs: Baseline's run and the Simulation's cached run for one plan
 * input. `coastFireReadingOf` builds the reading every surface words.
 */
import { findCoastFireAge } from "@/lib/pure/retirement/coast-fire";
import {
  coastFireReadingOf,
  type CoastFireBaselineRun,
} from "@/lib/pure/retirement/coast-fire-reading";
import {
  prepareEngineInput,
  prepareProjectionRun,
  setupNotes,
} from "@/server/services/projection/projection-run";
import { savedPlanInput } from "./saved-plan-input";
import { peekCoastFireRun } from "./simulation-cache";

type Ctx = Parameters<typeof peekCoastFireRun>[0];
type CoastFireInput = Parameters<typeof peekCoastFireRun>[1];
type FirstRow = NonNullable<CoastFireBaselineRun["asOf"]>;

/** Baseline's answer at fixed returns, with its setup notes, the plan's first row and its
 *  primary person. */
async function runBaseline(
  ctx: Ctx,
  input: CoastFireInput,
): Promise<CoastFireBaselineRun> {
  const { payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  if (!payload) return { answer: { result: null, notes: [] } };
  if (payload.notConfigured)
    return {
      answer: {
        result: null,
        notes: [],
        notConfigured: payload.notConfigured,
      },
    };
  const engineInput = await prepareEngineInput(ctx.db, payload, input);
  return {
    answer: {
      // Its today's-dollar figures come from the run's own price level.
      result: findCoastFireAge(engineInput),
      notes: setupNotes([engineInput], []),
    },
    asOf: {
      year: engineInput.asOfDate.getFullYear(),
      age: engineInput.currentAge,
    },
    person: payload.primaryPerson.name,
  };
}

/** The router's `computeCoastFire`: Baseline's answer, its setup notes and, when it ran, the
 *  plan's first row as `firstYear`. */
export async function baselineCoastFire(
  ctx: Ctx,
  input: CoastFireInput,
): Promise<CoastFireBaselineRun["answer"] & { firstYear?: FirstRow }> {
  const { answer, asOf } = await runBaseline(ctx, input);
  return asOf ? { ...answer, firstYear: asOf } : answer;
}

/** The reading for `input`, or for the saved plan when none is sent. */
export async function coastFireReading(ctx: Ctx, sent?: CoastFireInput) {
  const input = sent ?? (await savedPlanInput(ctx.db));
  const [baseline, peek] = await Promise.all([
    runBaseline(ctx, input),
    peekCoastFireRun(ctx, input),
  ]);
  return coastFireReadingOf(baseline, peek);
}
