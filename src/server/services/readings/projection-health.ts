/** The projection health reading's input: the callouts the page's projection response carries. */
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { projectionHealthReadingOf } from "@/lib/pure/retirement/plan-health-reading";
import { planHealthOf } from "@/server/services/projection/plan-health";
import { prepareProjectionRun } from "@/server/services/projection/projection-run";

type Ctx = Parameters<typeof prepareProjectionRun>[0];

/** With no selection, the active profiles'. */
export async function projectionHealthReading(
  ctx: Ctx,
  selection?: ProfileSelection,
) {
  const { data, payload } = await prepareProjectionRun(ctx, { selection });
  // The page shows the card only once the Projection runs.
  if (!payload || payload.notConfigured)
    return projectionHealthReadingOf(null, payload?.notConfigured ?? null);
  return projectionHealthReadingOf(planHealthOf(data, payload).callouts, null);
}
