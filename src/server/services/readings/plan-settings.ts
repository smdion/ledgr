/**
 * The plan settings reading's inputs: the fixed-return Projection with its settings and return
 * table, and the Simulation's inputs, for one plan input. `planSettingsReadingOf` builds it.
 */
import { planSettingsReadingOf } from "@/lib/pure/retirement/plan-settings-reading";
import { planRuns } from "./plan-run";
import type { peekPortfolioRun, PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The reading for `input`, or for the saved plan when none is sent, with the request's instant
 *  it was read at. */
export async function planSettingsReading(ctx: Ctx, sent?: PortfolioRunInput) {
  const { baseline, peek } = await planRuns(ctx, sent);
  return {
    ...planSettingsReadingOf(baseline, peek),
    readAt: ctx.scope.asOf.toISOString(),
  };
}
