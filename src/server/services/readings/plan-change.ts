/**
 * The saved plan beside the saved plan with one or more changes, both at fixed returns, for the
 * chat's try_plan. The runs are the readings' own (`planRuns`), so the saved side is the page's.
 * Nothing is saved, and no page shows it.
 */
import {
  WHAT_IF_EXTRA_SAVING,
  WHAT_IF_KEEPS_CHANGES_BY_YEAR,
  WHAT_IF_NO_SIMULATION,
  WHAT_IF_NOT_YOUR_PLAN,
  WHAT_IF_REFUSALS,
  WHAT_IF_SIZED_FROM_BALANCE,
  WHAT_IF_TYPED_SPENDING,
} from "@/lib/config/display-labels/what-if";
import { nestEggReadingOf } from "@/lib/pure/retirement/nest-egg-reading";
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  fixedSide,
  spendingLeverReach,
  whatIfPlanOf,
  whatIfRefusal,
  type PlanChange,
} from "@/lib/pure/retirement/what-if";
import { prepareProjectionRun } from "@/server/services/projection/projection-run";
import { planRuns } from "./plan-run";
import { savedPlanInput } from "./saved-plan-input";
import type { peekPortfolioRun } from "./simulation-cache";

type Ctx = Parameters<typeof peekPortfolioRun>[0];
type Runs = Awaited<ReturnType<typeof planRuns>>;

/** The saved plan a change is tried on: its input and runs, and what decides whether the change
 *  can run (`plan`), null when the plan isn't set up. */
async function savedPlanToChange(ctx: Ctx) {
  const input = await savedPlanInput(ctx.db);
  const [saved, { payload }] = await Promise.all([
    planRuns(ctx, input),
    prepareProjectionRun(ctx, input),
  ]);
  const first = saved.baseline.result?.projectionByYear[0];
  const plan =
    !payload || payload.notConfigured || !first
      ? null
      : whatIfPlanOf({
          firstYear: first.year,
          earnerIds: payload.household.activeJobs.map((job) => job.personId),
          people: payload.household.perPersonSettings,
          retirementBudget: payload.baseEngineInput.decumulationAnnualExpenses,
        });
  return { input, saved, plan };
}

/** One side in today's dollars: does it last, when it fails, the nest egg and what is left. */
function sideOf(runs: Runs) {
  const side = fixedSide(
    planVerdictReadingOf(runs.baseline, runs.peek),
    nestEggReadingOf(runs.baseline, runs.peek),
  );
  if (!side) return null;
  return {
    lasts: side.holds,
    failsIn: side.failure?.year ?? null,
    retirementYear: side.atRetirement.year,
    nestEggAtRetirement: side.atRetirement.fixed?.today ?? null,
    endYear: side.atEnd.year,
    leftAtEnd: side.atEnd.fixed?.today ?? null,
  };
}

/** Both sides, or why the change can't run on this plan. */
export async function planChangeReading(ctx: Ctx, change: PlanChange) {
  const { input, saved, plan } = await savedPlanToChange(ctx);
  const refused = plan ? whatIfRefusal(change, plan) : "notSetUp";
  if (refused) return { refused: WHAT_IF_REFUSALS[refused] };
  const changed = await planRuns(ctx, input, change);
  const reach = spendingLeverReach(
    changed.baseline.result?.projectionByYear ?? [],
  );
  const movesSpending = change.retirementSpending !== 0;
  return {
    dollars: "today's dollars, at fixed returns",
    savedPlan: sideOf(saved),
    changedPlan: sideOf(changed),
    savedPlanSimulationSuccessRate: saved.peek.result?.successRate ?? null,
    assumes: [
      WHAT_IF_NOT_YOUR_PLAN,
      WHAT_IF_NO_SIMULATION,
      ...(change.retireYears !== 0 ? [WHAT_IF_KEEPS_CHANGES_BY_YEAR] : []),
      ...(change.extraSaving > 0 ? [WHAT_IF_EXTRA_SAVING] : []),
      ...(movesSpending && reach.sizedFromBalance
        ? [WHAT_IF_SIZED_FROM_BALANCE]
        : []),
      ...(movesSpending && reach.typedSpending ? [WHAT_IF_TYPED_SPENDING] : []),
    ],
  };
}
