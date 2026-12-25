/** The stress test reading's inputs: the page's own stress test query and the growth rate
 *  schedule its table reads. */
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { stressTestReadingOf } from "@/lib/pure/simulation/stress-test-reading";
import { stressTestRun } from "@/server/services/projection/stress-test";

type Ctx = Parameters<typeof stressTestRun>[0];

/** With no selection, the active profiles'. */
export async function stressTestReading(
  ctx: Ctx,
  selection?: ProfileSelection,
) {
  const { output, schedule } = await stressTestRun(ctx, { selection });
  return stressTestReadingOf({
    runs: output.plan && {
      plan: output.plan,
      scenarios: output.scenarios,
      notes: output.notes,
    },
    notConfigured: ("notConfigured" in output && output.notConfigured) || null,
    schedule,
  });
}
