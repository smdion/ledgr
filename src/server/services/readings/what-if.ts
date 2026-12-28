/**
 * The what-if reading: the saved plan and the saved plan with one lever moved, each through the
 * plan readings' own runs (`planRuns`), at fixed returns. Nothing is saved, and no page reads it.
 */
import { nestEggReadingOf } from "@/lib/pure/retirement/nest-egg-reading";
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  spendingLeverReach,
  whatIfPlanOf,
  whatIfReadingOf,
  whatIfRefusal,
} from "@/lib/pure/retirement/what-if";
import type { WhatIf } from "@/lib/pure/retirement/what-if.schema";
import { prepareProjectionRun } from "@/server/services/projection/projection-run";
import { planRuns } from "./plan-run";
import { savedPlanInput } from "./saved-plan-input";
import type { peekPortfolioRun } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];

/** Both readings a side is worded from. */
function sideOf(runs: Awaited<ReturnType<typeof planRuns>>) {
  return {
    verdict: planVerdictReadingOf(runs.baseline, runs.peek),
    nestEgg: nestEggReadingOf(runs.baseline, runs.peek),
  };
}

/** The saved plan beside the what-if, or why the what-if can't run on this plan. */
export async function whatIfReading(ctx: Ctx, whatIf: WhatIf) {
  const input = await savedPlanInput(ctx.db);
  const [saved, { payload }] = await Promise.all([
    planRuns(ctx, input),
    prepareProjectionRun(ctx, input),
  ]);
  const first = saved.baseline.result?.projectionByYear[0];
  const served = {
    readAt: ctx.scope.asOf.toISOString(),
    run: saved.peek.state,
  };
  if (!payload || payload.notConfigured || !first)
    return { whatIf, refused: "notSetUp" as const, ...served };
  const refused = whatIfRefusal(
    whatIf,
    whatIfPlanOf({
      firstYear: first.year,
      earnerIds: payload.activeJobs.map((job) => job.personId),
      people: payload.perPersonSettings,
      retirementBudget: payload.baseEngineInput.decumulationAnnualExpenses,
    }),
  );
  if (refused) return { whatIf, refused, ...served };
  const scenario = await planRuns(ctx, input, whatIf);
  return {
    ...whatIfReadingOf({
      whatIf,
      saved: sideOf(saved),
      scenario: sideOf(scenario),
      spendingReach: spendingLeverReach(
        scenario.baseline.result?.projectionByYear ?? [],
      ),
    }),
    refused: null,
    ...served,
  };
}
