/** A job's checks this year: the year schedule's rows before its start and after its last check are empty. */
import type { PaycheckInput } from "./paycheck.types";
import {
  checksPaidYtd,
  countPeriodsElapsed,
  monthsElapsedYtd,
  periodsBeforeStart,
} from "./pay-periods-in-year";
import { addDays, payCalendarDayOf } from "@/lib/utils/date";
import { safeDivide } from "@/lib/utils/math";
import { yearPaydays } from "./year-paydays";
import { type JobForPaycheckInput, jobScheduleDates } from "./paycheck-input";

type JobEnd = Pick<
  PaycheckInput,
  "asOfDate" | "payPeriod" | "anchorPayDate" | "endDate"
>;

/** The job's last day when it falls in the schedule's year (`asOfDate`'s), else null. */
export function lastDayThisYear(input: JobEnd): JobEnd["asOfDate"] | null {
  const end = input.endDate;
  return end && end.getUTCFullYear() === input.asOfDate.getUTCFullYear()
    ? end
    : null;
}

/**
 * The job's last check this year (as of `asOfDate`'s year): the paydays
 * through its last day when it ends this year, else the year's last check.
 */
export function lastCheckThisYear(input: JobEnd): number {
  const paydays = yearPaydays(input);
  const end = lastDayThisYear(input);
  if (!end) return paydays;
  return Math.min(
    paydays,
    countPeriodsElapsed(end, input.payPeriod, input.anchorPayDate),
  );
}

/** A job's checks in `asOfDate`'s year: the paydays before its start, its last check and the
 *  checks it pays this year (`total`). */
export function jobChecksThisYear(
  input: JobEnd & Pick<PaycheckInput, "startDate">,
) {
  const beforeStart = periodsBeforeStart(
    input.asOfDate,
    input.payPeriod,
    input.anchorPayDate,
    input.startDate,
  );
  const lastCheck = lastCheckThisYear(input);
  return {
    beforeStart,
    lastCheck,
    total: Math.max(0, lastCheck - beforeStart),
  };
}

export type JobChecks = ReturnType<typeof jobChecksThisYear>;

/** The checks a yearly amount is spread over: the job's own this year. A job with no check this
 *  year: a whole year of them. */
export const spreadChecks = (input: PaycheckInput): number =>
  jobChecksThisYear(input).total || yearPaydays(input);

/** A job's checks in `asOfDate`'s year (through `lastDay` when given, else its own end) and their
 *  share of the year's paydays, or of a row's covered checks (`covered`, coveredChecks): a year of
 *  27 paydays pays 27/26 of a percent of the salary. */
export function jobCheckShare(
  job: Pick<JobForPaycheckInput, "anchorPayDate" | "startDate" | "endDate">,
  payPeriod: PaycheckInput["payPeriod"],
  asOfDate: PaycheckInput["asOfDate"],
  { lastDay, covered }: { lastDay?: string; covered?: number | undefined } = {},
) {
  const endDate = lastDay ?? job.endDate;
  const dates = jobScheduleDates({ ...job, payPeriod, endDate });
  const input = { asOfDate, payPeriod, ...dates };
  const checks = jobChecksThisYear(input);
  const paydays = yearPaydays(input);
  const periods = covered ?? paydays;
  const share = checks.total / periods;
  return { ...checks, dates, paydays, periods, share };
}

/** A job's checks paid by `asOfDate` this year (at most its `total`) and the share still to come,
 *  `left`: its checks after `asOfDate`, as jobCheckShare's `share`. `lastMonth` is where its monthly
 *  rows stop: 12 × its last check ÷ the year's paydays. */
export function jobChecksLeft(
  job: Parameters<typeof jobCheckShare>[0],
  payPeriod: PaycheckInput["payPeriod"],
  asOfDate: PaycheckInput["asOfDate"],
  covered?: number,
) {
  const checks = jobCheckShare(job, payPeriod, asOfDate, { covered });
  const { total, periods, paydays, dates } = checks;
  const paid = Math.min(
    total,
    checksPaidYtd(asOfDate, payPeriod, dates.anchorPayDate, dates.startDate),
  );
  return {
    ...checks,
    paid,
    left: safeDivide(total - paid, periods, 0),
    lastMonth: safeDivide(12 * checks.lastCheck, paydays, 12),
  };
}

/** A row's year still to come: its job's checks left and last month (jobChecksLeft); with no
 *  job's schedule (`covered` not read), the year's paydays left, estimated from the month, through
 *  December. `periods` is the year of checks one check is a share of. */
export function rowYearLeft(
  job:
    | (Parameters<typeof jobCheckShare>[0] & {
        payPeriod: PaycheckInput["payPeriod"] | null | undefined;
      })
    | undefined,
  asOfDate: PaycheckInput["asOfDate"],
  periodsPerYear: number,
  covered?: number,
): { checksLeft: number; lastMonth: number; periods: number } {
  if (job?.payPeriod) {
    const checks = jobChecksLeft(job, job.payPeriod, asOfDate, covered);
    const { left: checksLeft, lastMonth, periods } = checks;
    return { checksLeft, lastMonth, periods };
  }
  const elapsed = Math.round((asOfDate.getMonth() / 12) * periodsPerYear);
  const left = Math.max(0, periodsPerYear - elapsed);
  return {
    checksLeft: safeDivide(left, periodsPerYear, 1),
    lastMonth: 12,
    periods: periodsPerYear,
  };
}

/** A row's year from the first day it is paid: what rowYearLeft (with its `covered`) and the
 *  months say the day before `startsOn`, or all of `asOfDate`'s year when that isn't inside it.
 *  `eve`: that day before. */
export function rowYearFromStart(
  job: Parameters<typeof rowYearLeft>[0],
  asOfDate: PaycheckInput["asOfDate"],
  periodsPerYear: number,
  startsOn: string | null,
  covered?: number,
): ReturnType<typeof rowYearLeft> & {
  monthsElapsed: number;
  eve: PaycheckInput["asOfDate"] | null;
} {
  if (startsOn !== null && startsOn > `${asOfDate.getFullYear()}-01-01`) {
    const eve = payCalendarDayOf(addDays(startsOn, -1));
    return {
      ...rowYearLeft(job, eve, periodsPerYear, covered),
      monthsElapsed: monthsElapsedYtd(eve),
      eve,
    };
  }
  const year = rowYearLeft(job, asOfDate, periodsPerYear, covered);
  const checksLeft = job?.payPeriod
    ? jobCheckShare(job, job.payPeriod, asOfDate, { covered }).share
    : 1;
  return { ...year, checksLeft, monthsElapsed: 0, eve: null };
}
