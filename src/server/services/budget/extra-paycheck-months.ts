/** The month walk both extra-paycheck materializers share. Savings and
 *  Budget mode split every job by `isExtraPaycheckBudgetMode`, so each job
 *  is walked by exactly one of them. */

import * as schema from "@/lib/db/schema";
import type { SalaryEntry } from "@/lib/db/shapes/salary-entry-defaults";
import { hasJobEnded } from "@/lib/pure/household/profiles";
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
} from "@/lib/pure/paycheck/extra-paycheck-months";
import { extraPaycheckSchedule } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { payCalendarFrom } from "@/lib/pure/paycheck/pay-periods-in-year";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { currentMonthKey } from "@/lib/utils/date-keys";
import type { Db } from "@/lib/db";

/** Months walked from the current one: the 10-year projection window. */
const HORIZON_MONTHS = 120;

export type ExtraPaycheckMode = "savings" | "budget";

export type ExtraPaycheckJob = {
  id: number;
  personId: number;
  routing: SalaryEntry["extraPaycheckRouting"];
  /** `YYYY-MM-01` of each month with an extra paycheck, in order. */
  monthDates: string[];
};

/**
 * Every real job in `mode` that hasn't ended, the next one included, in the
 * order the jobs table returns them, with its extra-paycheck months from `now`'s
 * month on, inside its own days. A job with no pay schedule is left out.
 */
export async function loadExtraPaycheckJobs(
  db: Db,
  now: Date,
  mode: ExtraPaycheckMode,
): Promise<ExtraPaycheckJob[]> {
  const allJobs = await db
    .select({
      id: schema.jobs.id,
      personId: schema.jobs.personId,
      startDate: schema.jobs.startDate,
      endDate: schema.jobs.endDate,
      firstCheckEarlyYear: schema.jobs.firstCheckEarlyYear,
      isSpeculative: schema.jobs.isSpeculative,
    })
    .from(schema.jobs);
  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(db, null);

  const jobs: ExtraPaycheckJob[] = [];
  for (const job of allJobs) {
    if (job.isSpeculative) continue;
    const entry = salaryProfileActiveMap.get(job.id);
    const routing = entry?.extraPaycheckRouting ?? null;
    if (isExtraPaycheckBudgetMode(routing) !== (mode === "budget")) continue;
    if (hasJobEnded(job, now)) continue;
    const { anchorPayDate, payPeriod } = extraPaycheckSchedule(routing, entry);
    if (!anchorPayDate || !payPeriod) continue;
    jobs.push({
      id: job.id,
      personId: job.personId,
      routing,
      monthDates: getExtraPaycheckMonthKeys(
        payCalendarFrom(anchorPayDate, job),
        payPeriod,
        currentMonthKey(now),
        HORIZON_MONTHS,
        job,
      ),
    });
  }
  return jobs;
}
