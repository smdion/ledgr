/** What a reading weighs for one plan input: the Projection at fixed returns with the settings
 *  it ran on, the Simulation's cached run, and the saved plan's input when none is sent. */
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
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
import {
  withExtraSaving,
  type PlanChange,
} from "@/lib/pure/retirement/what-if";
import { savedPlanInput } from "./saved-plan-input";
import {
  peekPortfolioRun,
  runStateOf,
  type PortfolioRunInput,
} from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The Projection at fixed returns for `input`, with its settings and people, or why it
 *  isn't set up. */
async function runBaseline(
  ctx: Ctx,
  input: PortfolioRunInput,
  whatIf?: PlanChange,
) {
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
    whatIf,
  });
  const notes = snapshotPickRunNotes(data);
  if (!payload) return { result: null, notes };
  if (payload.notConfigured)
    return { result: null, notes, notConfigured: payload.notConfigured };
  const saved = await prepareEngineInput(ctx, payload, input);
  const engineInput = whatIf?.extraSaving
    ? {
        ...saved,
        accumulationOverrides: withExtraSaving(
          saved.accumulationOverrides,
          whatIf.extraSaving,
          {
            today: ctx.scope.today,
            withdrawalsStartYear: saved.withdrawalsStartYear,
            inflation: saved.inflationRate,
          },
        ),
      }
    : saved;
  const result = await projectionResultFor(ctx, engineInput);
  const { household, plan, accounts } = payload;
  const mark = socialSecurityMark(household.perPersonSettings);
  return {
    // Every reading of the plan carries the mark, not only those that send the warnings.
    notes: mark === null ? notes : [...notes, mark],
    warnings: projectionWarnings(accounts, result.warnings),
    result,
    settings: projectionSettings(payload),
    perPersonSettings: household.perPersonSettings,
    returnRates: returnRateSummary(plan.relevantReturnRates, household),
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

/** A what-if's Simulation: none runs, and the saved plan's cached run isn't the what-if's. */
const NO_WHAT_IF_RUN: Awaited<ReturnType<typeof peekRun>> = {
  result: null,
  inputs: null,
  computedAt: null,
  state: { status: "notRun" },
};

/** Both runs for `sent`, or for the saved plan when none is sent, at the saved Trials and Tax
 *  Mode as a page's run. A page's readings in one request share them, so the engine runs once and
 *  the peek reads the cache once. With `whatIf`, the fixed-return run alone, with that lever. */
export async function planRuns(
  ctx: Ctx,
  sent?: PortfolioRunInput,
  whatIf?: PlanChange,
) {
  const input = sent ?? (await savedPlanInput(ctx.db));
  const build = async () => {
    if (whatIf)
      return {
        baseline: await runBaseline(ctx, input, whatIf),
        peek: NO_WHAT_IF_RUN,
      };
    const [baseline, peek] = await Promise.all([
      runBaseline(ctx, input),
      peekRun(ctx, input),
    ]);
    return { baseline, peek };
  };
  const key = JSON.stringify(whatIf ? [input, whatIf] : input);
  if (ctx.db !== ctx.scope.db) return build();
  return ctx.scope.share(`plan-runs:${key}`, build);
}
