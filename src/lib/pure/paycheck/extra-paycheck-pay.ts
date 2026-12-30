/** A job's extra paycheck (the third in a month, paid every two weeks): the schedule it follows, the
 *  amount saved for it, and what a month holds of one the budget keeps. */
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
  type JobDays,
} from "./extra-paycheck-months";
import { projectedNetPay } from "./net-pay-growth";
import { type FirstCheckEarly, payCalendarFrom } from "./pay-periods-in-year";

/** Paychecks in a month that has an extra one. */
const CHECKS_IN_EXTRA_MONTH = 3;

type PaySchedule = {
  payPeriod?: string | null;
  anchorPayDate?: string | null;
};

type SavedPay = {
  baseNetPayPerCheck?: number;
  baseYear?: number;
  yearlyGrowth?: Parameters<typeof projectedNetPay>[3];
};

/** A job's days and pay schedule with its extra-paycheck routing. */
export type ExtraPaycheckJob = JobDays &
  FirstCheckEarly &
  PaySchedule & {
    extraPaycheckRouting?:
      (PaySchedule & { rules?: unknown[]; enabled?: boolean }) | null;
  };

/** The schedule a job's extra paychecks follow: the one saved with the routing wins (its `null`
 *  anchor included); routing saved without one reads the job's Salary Profile entry. */
export const extraPaycheckSchedule = (
  routing: PaySchedule | null | undefined,
  entry: PaySchedule | undefined,
) => ({
  payPeriod: routing?.payPeriod ?? entry?.payPeriod ?? null,
  anchorPayDate:
    routing?.anchorPayDate !== undefined
      ? routing.anchorPayDate
      : (entry?.anchorPayDate ?? null),
});

/** The net-pay snapshot a routing stores: one check's storable net pay, dated with the year it was
 *  worked out in (`asOf`'s, the household's) and the schedule it was worked out under. */
export const netPaySnapshot = <Period, Anchor>(
  pay: { netPayPerCheck: number; payPeriod: Period; anchorPayDate: Anchor },
  asOf: Date,
) => ({
  baseNetPayPerCheck: pay.netPayPerCheck,
  baseYear: asOf.getFullYear(),
  payPeriod: pay.payPeriod,
  anchorPayDate: pay.anchorPayDate,
});

/** The extra paycheck's amount in `month` (`YYYY-MM…`): the net pay saved with the routing, grown
 *  from its base year (`nowYear` when none is saved). Undefined when no net pay is saved. */
export function savedExtraPaycheck(
  routing: SavedPay | null | undefined,
  month: string,
  nowYear: number,
): number | undefined {
  const base = routing?.baseNetPayPerCheck;
  if (base === undefined) return undefined;
  const year = Number(month.slice(0, 4));
  const { baseYear = nowYear, yearlyGrowth = {} } = routing!;
  return projectedNetPay(base, year, baseYear, yearlyGrowth);
}

/** What this month (`YYYY-MM-01`) holds of a job's extra paycheck when the budget keeps it: one
 *  more check at today's `netPay`, as its other two are. A budget of over two checks a month
 *  already holds part of it, so only the rest of the month's three checks is added. */
export function keptExtraPaycheck(
  job: ExtraPaycheckJob,
  { netPay, perMonth }: { netPay: number; perMonth: number },
  month: string,
): number {
  const routing = job.extraPaycheckRouting;
  if (!isExtraPaycheckBudgetMode(routing)) return 0;
  const { payPeriod, anchorPayDate } = extraPaycheckSchedule(routing, job);
  if (!payPeriod || !anchorPayDate) return 0;
  const calendar = payCalendarFrom(anchorPayDate, job);
  const lands = getExtraPaycheckMonthKeys(calendar, payPeriod, month, 1, job);
  if (lands.length === 0) return 0;
  return netPay * Math.min(1, Math.max(0, CHECKS_IN_EXTRA_MONTH - perMonth));
}
