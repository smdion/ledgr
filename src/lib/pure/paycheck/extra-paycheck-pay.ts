/** A job's extra paycheck (the third in a month, paid every two weeks): its amount in a month ahead,
 *  and what a month holds of one the budget keeps. */
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
  type JobDays,
} from "./extra-paycheck-months";
import { projectedNetPay } from "./net-pay-growth";
import { type FirstCheckEarly, payCalendarFrom } from "./pay-periods-in-year";

/** Paychecks in a month that has an extra one. */
const CHECKS_IN_EXTRA_MONTH = 3;

/** A job's days and pay schedule with its extra-paycheck routing. */
export type ExtraPaycheckJob = JobDays &
  FirstCheckEarly & {
    payPeriod?: string | null;
    anchorPayDate?: string | null;
    extraPaycheckRouting?: { rules?: unknown[]; enabled?: boolean } | null;
  };

/** The extra paycheck's amount in `month` (`YYYY-MM…`): today's net pay per check, grown from
 *  `thisYear` by the routing's yearly growth. */
export const extraPaycheckIn = (
  month: string,
  { netPay, thisYear }: { netPay: number; thisYear: number },
  yearlyGrowth: Parameters<typeof projectedNetPay>[3] = {},
): number =>
  projectedNetPay(netPay, Number(month.slice(0, 4)), thisYear, yearlyGrowth);

/** What this month (`YYYY-MM-01`) holds of a job's extra paycheck when the budget keeps it: one
 *  more check at today's `netPay`, as its other two are. A budget of over two checks a month
 *  already holds part of it, so only the rest of the month's three checks is added. */
export function keptExtraPaycheck(
  job: ExtraPaycheckJob,
  { netPay, perMonth }: { netPay: number; perMonth: number },
  month: string,
): number {
  if (!isExtraPaycheckBudgetMode(job.extraPaycheckRouting)) return 0;
  const { payPeriod, anchorPayDate } = job;
  if (!payPeriod || !anchorPayDate) return 0;
  const calendar = payCalendarFrom(anchorPayDate, job);
  const lands = getExtraPaycheckMonthKeys(calendar, payPeriod, month, 1, job);
  if (lands.length === 0) return 0;
  return netPay * Math.min(1, Math.max(0, CHECKS_IN_EXTRA_MONTH - perMonth));
}

/** The extra paychecks the budget keeps that land in this month (`YYYY-MM-01`), each a whole check at
 *  today's net pay. A job with no `netPay` adds none: the routing list gives it only to jobs with
 *  rules, unless asked for every job. */
export function keptExtraPaychecks(
  jobs: readonly (ExtraPaycheckJob & {
    netPay?: { perCheck: number | null };
  })[],
  month: string,
): number {
  const perMonth = CHECKS_IN_EXTRA_MONTH - 1;
  let total = 0;
  for (const job of jobs) {
    const netPay = job.netPay?.perCheck ?? null;
    if (netPay !== null)
      total += keptExtraPaycheck(job, { netPay, perMonth }, month);
  }
  return total;
}
