/**
 * The Coast FIRE reading's inputs: Baseline's run and the Simulation's cached run for one plan
 * input. `coastFireReadingOf` builds the reading every surface words.
 */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { snapshotPickRunNotes } from "@/server/services/profiles/active-profile-notes";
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
import { peekCoastFireRun, runStateOf } from "./simulation-cache";

type Ctx = Parameters<typeof peekCoastFireRun>[0];
type CoastFireInput = Parameters<typeof peekCoastFireRun>[1];
/** Baseline's answer at fixed returns, with its setup notes, the plan's first row and its
 *  people. */
async function runBaseline(
  ctx: Ctx,
  input: CoastFireInput,
): Promise<CoastFireBaselineRun> {
  const { data, payload } = await prepareProjectionRun(ctx, {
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
  const engineInput = await prepareEngineInput(ctx, payload, input);
  return {
    answer: {
      // Its today's-dollar figures come from the run's own price level.
      result: findCoastFireAge(engineInput),
      notes: setupNotes([engineInput], snapshotPickRunNotes(data)),
    },
    plan: {
      asOf: {
        year: engineInput.asOfDate.getFullYear(),
        age: engineInput.currentAge,
      },
      people: payload.household.perPersonSettings,
    },
  };
}

/** The router's `computeCoastFire`: Baseline's answer and its setup notes. */
export async function baselineCoastFire(ctx: Ctx, input: CoastFireInput) {
  return (await runBaseline(ctx, input)).answer;
}

/** The reading for `input`, or for the saved plan when none is sent, with its run state (the
 *  Coast FIRE Simulation runs the profile's glide path) and the request's instant it was read at. */
export async function coastFireReading(ctx: Ctx, sent?: CoastFireInput) {
  const input: CoastFireInput = sent ?? (await savedPlanInput(ctx.db));
  const [baseline, peek, { payload }] = await Promise.all([
    runBaseline(ctx, input),
    peekCoastFireRun(ctx, input),
    prepareProjectionRun(ctx, {
      selection: input.selection,
      snapshotId: input.snapshotId,
    }),
  ]);
  return {
    ...coastFireReadingOf(baseline, peek),
    // With no payload or no growth choice there is no run, so the key is never read.
    run: runStateOf(
      peek,
      payload?.plan.growthModel.growthChoice ?? DEFAULT_SIMULATION.preset,
    ),
    readAt: ctx.scope.asOf.toISOString(),
  };
}
