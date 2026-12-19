/**
 * The year reading's inputs: the fixed-return Projection with its settings, and the portfolio
 * Simulation's cached run, for one plan input. `yearDetailReadingOf` builds the reading.
 */
import { yearDetailReadingOf } from "@/lib/pure/retirement/year-detail-reading";
import { planRuns } from "./plan-run";
import type { peekPortfolioRun, PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** One year's reading for `plan`, or for the saved plan when none is sent, with its run state
 *  and the request's instant it was read at. */
export async function yearReading(
  ctx: Ctx,
  { year, plan }: { year: number; plan?: PortfolioRunInput },
) {
  const { baseline, peek } = await planRuns(ctx, plan);
  return {
    ...yearDetailReadingOf(baseline, peek, year),
    run: peek.state,
    readAt: ctx.scope.asOf.toISOString(),
  };
}
