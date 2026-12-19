/**
 * The withdrawal reading for today's saved plan: the fixed-return Projection and the portfolio
 * Simulation's cached run. `withdrawalReadingOf` builds the reading the chat words.
 */
import { withdrawalReadingOf } from "@/lib/pure/retirement/withdrawal-reading";
import { planRuns } from "./plan-run";

/** The reading, with its run state and the request's instant it was read at. */
export async function withdrawalReading(ctx: Parameters<typeof planRuns>[0]) {
  const { baseline, peek } = await planRuns(ctx);
  return {
    ...withdrawalReadingOf(baseline, peek),
    run: peek.state,
    readAt: ctx.scope.asOf.toISOString(),
  };
}
