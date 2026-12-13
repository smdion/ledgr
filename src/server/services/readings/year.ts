/**
 * The year reading's inputs: the fixed-return Projection with its settings, and the portfolio
 * Simulation's cached run, for one plan input. `yearDetailReadingOf` builds the reading.
 */
import { yearDetailReadingOf } from "@/lib/pure/retirement/year-detail-reading";
import { peekRun, runBaseline, savedRunInput } from "./plan-run";
import type { peekPortfolioRun, PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** One year's reading for `plan`, or for the saved plan when none is sent. */
export async function yearReading(
  ctx: Ctx,
  { year, plan }: { year: number; plan?: PortfolioRunInput },
) {
  const input = plan ?? (await savedRunInput(ctx));
  const [baseline, peek] = await Promise.all([
    runBaseline(ctx, input),
    peekRun(ctx, input),
  ]);
  return yearDetailReadingOf(baseline, peek, year);
}
