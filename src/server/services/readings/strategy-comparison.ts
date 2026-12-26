/** The strategy comparison reading's input: the comparison the page last ran, through the
 *  readings' peek, so the chat never starts a strategy run or a Simulation. */
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { strategyComparisonReadingOf } from "@/lib/pure/retirement/strategy-comparison-reading";
import { peekStrategyComparison } from "@/server/services/readings/simulation-cache";

/** With no selection, the active profiles'. */
export async function strategyComparisonReading(
  ctx: Parameters<typeof peekStrategyComparison>[0],
  selection?: ProfileSelection,
) {
  return strategyComparisonReadingOf(
    await peekStrategyComparison(ctx, selection),
    ctx.scope.asOf.toISOString(),
  );
}
