/**
 * The nest egg reading's inputs: the fixed-return Projection with its settings, and the portfolio
 * Simulation's cached run, for one plan input. `nestEggReadingOf` builds the reading.
 */
import { nestEggReadingOf } from "@/lib/pure/retirement/nest-egg-reading";
import { planRuns } from "./plan-run";
import type { peekPortfolioRun, PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The reading for `input`, or for the saved plan when none is sent, with its run state and the
 *  request's instant it was read at. */
export async function nestEggReading(ctx: Ctx, sent?: PortfolioRunInput) {
  const { baseline, peek } = await planRuns(ctx, sent);
  return {
    ...nestEggReadingOf(baseline, peek),
    run: peek.state,
    readAt: ctx.scope.asOf.toISOString(),
  };
}
