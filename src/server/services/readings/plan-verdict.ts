/**
 * The plan verdict reading's inputs: the fixed-return Projection and the portfolio Simulation's
 * cached run for one plan input. `planVerdictReadingOf` builds the reading the chat words.
 */
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import { planRuns } from "./plan-run";
import type { peekPortfolioRun, PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The reading for `input`, or for the saved plan when none is sent, with its run state and the
 *  request's instant it was read at. */
export async function planVerdictReading(ctx: Ctx, sent?: PortfolioRunInput) {
  const { baseline, peek } = await planRuns(ctx, sent);
  return {
    ...planVerdictReadingOf(baseline, peek),
    run: peek.state,
    readAt: ctx.scope.asOf.toISOString(),
  };
}
