/** The jobs whose extra paychecks go to savings, each with its months ahead and its net pay today. */

import { hasJobEnded } from "@/lib/pure/household/profiles";
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
} from "@/lib/pure/paycheck/extra-paycheck-months";
import { payCalendarFrom } from "@/lib/pure/paycheck/pay-periods-in-year";
import { shownNetPay } from "@/server/services/paycheck/job-net-pay";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { listJobs, listPersonNames } from "@/server/data/people";
import type { RequestScope } from "@/server/data/request-scope";
import { currentMonthKey } from "@/lib/utils/date-keys";

/** The 10-year projection window. */
const HORIZON_MONTHS = 120;

/**
 * Every real Savings-mode job with routing rules that hasn't ended, the next one included, by id.
 * `monthDates` are the `YYYY-MM-01` of the months, from this one on and inside the job's own days,
 * that hold an extra paycheck. `netPay` is its net pay per check today, null when no month lands or
 * Ledgr can't work it out. A job with no pay schedule is left out.
 */
export async function loadExtraPaycheckJobs(scope: RequestScope) {
  const [allJobs, people, entries] = await Promise.all([
    scope.load(listJobs),
    scope.load(listPersonNames),
    scope.load(loadEffectiveSalaryProfile),
  ]);
  const planned = [];
  for (const job of allJobs.toSorted((a, b) => a.id - b.id)) {
    if (job.isSpeculative || hasJobEnded(job, scope.asOf)) continue;
    const entry = entries.get(job.id);
    const routing = entry?.extraPaycheckRouting;
    if (!entry?.payPeriod || !entry.anchorPayDate) continue;
    if (!routing || isExtraPaycheckBudgetMode(routing)) continue;
    const monthDates = getExtraPaycheckMonthKeys(
      payCalendarFrom(entry.anchorPayDate, job),
      entry.payPeriod,
      currentMonthKey(scope.asOf),
      HORIZON_MONTHS,
      job,
    );
    const netPay =
      monthDates.length > 0
        ? (await shownNetPay(scope, job.id)).perCheck
        : null;
    planned.push({
      personName: people.find((p) => p.id === job.personId)?.name ?? "Unknown",
      routing,
      netPay,
      monthDates,
    });
  }
  return planned;
}
