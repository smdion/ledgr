/** What the monthly budget leaves before savings goals (take-home − budgeted, at the active budget
 *  column), as the Savings page shows it. */
import {
  computeMaxMonthlyFunding,
  deriveBudgetMonthlyTotal,
} from "@/lib/pure/savings/savings-capacity";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import type { PayProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { activeBudgetColumnFrom } from "@/server/data/column-settings";
import { listJobs } from "@/server/data/people";
import type { RequestScope } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { computeBudgetActiveSummary } from "@/server/services/budget/active-summary";
import { sharedPaycheckSummary } from "@/server/services/paycheck/shared-summary";
import {
  resolveProfileSelection,
  summaryProfileIdsInput,
} from "@/server/services/profile-selection";
import { payCalendarDay } from "@/lib/utils/date";
import type { Db } from "@/lib/db";

type PoolIncome = {
  contributionProfileId?: number;
  salaryProfileId?: number;
  selection?: PayProfileSelection;
};

/** The pay, the monthly budget and what it leaves: what `usePoolInputs` gives the pages. */
async function loadPoolInputs(
  ctx: { db: Db; scope: RequestScope },
  profileId?: number,
  income?: PoolIncome,
) {
  const { contributionProfileId, salaryProfileId, selection } = income ?? {};
  const settings = await ctx.scope.load(listAppSettings);
  const [paycheckData, budgetSummary] = await Promise.all([
    sharedPaycheckSummary(ctx, {
      ...(contributionProfileId != null ? { contributionProfileId } : {}),
      ...(salaryProfileId != null ? { salaryProfileId } : {}),
    }),
    computeBudgetActiveSummary(ctx, {
      selectedColumn: activeBudgetColumnFrom(settings),
      ...(profileId ? { profileId } : {}),
      ...(selection ? { selection } : {}),
    }),
  ]);
  const budgetMonthlyTotal = deriveBudgetMonthlyTotal(budgetSummary);
  return {
    paycheckData,
    budgetMonthlyTotal,
    maxMonthlyFunding:
      budgetMonthlyTotal !== null
        ? computeMaxMonthlyFunding(paycheckData.people, budgetMonthlyTotal)
        : null,
  };
}

/**
 * `profileId` targets a budget profile (default: active); `income` is a page's profile ids
 * (paycheck) and selection (budget), so a save's pool matches its preview. Null with no budget or
 * no paycheck. Not computeSavingsSummary's pool.
 */
export async function computeLiveMaxMonthlyFunding(
  ctx: { db: Db; scope: RequestScope },
  profileId?: number,
  income?: PoolIncome,
): Promise<number | null> {
  return (await loadPoolInputs(ctx, profileId, income)).maxMonthlyFunding;
}

/** The pool's inputs on the active profiles, as the pages read them; null with no current job. */
export async function activePoolInputs(ctx: { db: Db; scope: RequestScope }) {
  const jobs = await ctx.scope.load(listJobs);
  // No current job, no paycheck: nothing more to read.
  if (filterActiveJobs(jobs, payCalendarDay(ctx.scope.asOf)).length === 0)
    return null;
  const active = await resolveProfileSelection(ctx.scope);
  return loadPoolInputs(ctx, undefined, {
    ...summaryProfileIdsInput(active),
    selection: {
      contribution: active.contribProfileId,
      salary: active.salaryProfileId,
    },
  });
}

/** What the active budget leaves a month, for a page that only reads it. */
export async function activeMonthlyLeft(ctx: { db: Db; scope: RequestScope }) {
  return (await activePoolInputs(ctx))?.maxMonthlyFunding ?? null;
}
