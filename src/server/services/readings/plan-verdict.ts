/**
 * The plan verdict reading's inputs: the fixed-return Projection and the portfolio Simulation's
 * cached run for one plan input. `planVerdictReadingOf` builds the reading the chat words.
 */
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import { runBaseline, savedRunInput } from "./plan-run";
import { peekPortfolioRun, type PortfolioRunInput } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** The reading for `input`, or for the saved plan when none is sent. */
export async function planVerdictReading(ctx: Ctx, sent?: PortfolioRunInput) {
  const input = sent ?? (await savedRunInput(ctx));
  const [baseline, peek] = await Promise.all([
    runBaseline(ctx, input),
    peekPortfolioRun(ctx, input),
  ]);
  return planVerdictReadingOf(baseline, {
    result: peek.result,
    computedAt: peek.simulationInputs?.computedAt ?? null,
    ...(peek.notConfigured && { notConfigured: peek.notConfigured }),
  });
}
