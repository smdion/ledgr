/** A job's checks this year: the year schedule's rows before its start and after its last check are empty. */
import type { PaycheckInput } from "./paycheck.types";
import {
  checksPaidYtd,
  countPeriodsElapsed,
  monthsElapsedYtd,
  periodsBeforeStart,
  periodsElapsedYtd,
} from "./pay-periods-in-year";
import { addDays, payCalendarDayOf } from "@/lib/utils/date";
import { safeDivide } from "@/lib/utils/math";
import { yearPaydays } from "./year-paydays";
import { getPeriodsPerYear } from "../../config/pay-periods";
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
 *  checks it pays this year (`total`); counted up to `lastAllowed` when given (the cap pass's
 *  year is the pay schedule's periods). */
export function jobChecksThisYear(
  input: JobEnd & Pick<PaycheckInput, "startDate">,
  lastAllowed = Infinity,
) {
  const beforeStart = periodsBeforeStart(
    input.asOfDate,
    input.payPeriod,
    input.anchorPayDate,
    input.startDate,
  );
  const lastCheck = Math.min(lastCheckThisYear(input), lastAllowed);
  return {
    beforeStart,
    lastCheck,
    total: Math.max(0, lastCheck - beforeStart),
  };
}

export type JobChecks = ReturnType<typeof jobChecksThisYear>;

/** The checks that carry a row's money: the job's own checks this year, none past its covered
 *  checks (an extra payday). A job with no check this year: a whole year of them. */
export function moneyCarryingChecks(
  ca: PaycheckInput["contributionAccounts"][number],
  input: PaycheckInput,
): number {
  const covered = ca.extraCheck?.coveredChecks;
  return (
    jobChecksThisYear(input, covered).total || (covered ?? yearPaydays(input))
  );
}

/** A job's checks in `asOfDate`'s year (through `lastDay` when given, else its own end) on its pay
 *  schedule's periods, where an extra payday (a 27th or 53rd) adds no money: their share of them.
 *  With `everyCheck` (a row's covered checks), every payday counts, over those. */
export function jobCheckShare(
  job: Pick<JobForPaycheckInput, "anchorPayDate" | "startDate" | "endDate">,
  payPeriod: PaycheckInput["payPeriod"],
  asOfDate: PaycheckInput["asOfDate"],
  { lastDay, everyCheck }: { lastDay?: string; everyCheck?: number } = {},
) {
  const periods = everyCheck ?? getPeriodsPerYear(payPeriod);
  const dates = jobScheduleDates(lastDay ? { ...job, endDate: lastDay } : job);
  const checks = jobChecksThisYear(
    { asOfDate, payPeriod, ...dates },
    everyCheck === undefined ? periods : Infinity,
  );
  return { ...checks, dates, periods, share: checks.total / periods };
}

/** A job's checks paid by `asOfDate` this year (at most its `total`) and the share still to come,
 *  `left`: its checks after `asOfDate` over its schedule's year of checks (jobCheckShare's unit).
 *  `lastMonth` is where its monthly rows stop: 12 × its last check ÷ that year, at most 12. */
export function jobChecksLeft(
  job: Parameters<typeof jobCheckShare>[0],
  payPeriod: PaycheckInput["payPeriod"],
  asOfDate: PaycheckInput["asOfDate"],
  everyCheck?: number,
) {
  const checks = jobCheckShare(job, payPeriod, asOfDate, { everyCheck });
  const { total, periods, dates } = checks;
  const paid = Math.min(
    total,
    checksPaidYtd(
      asOfDate,
      payPeriod,
      dates.anchorPayDate,
      periods,
      dates.startDate,
    ),
  );
  return {
    ...checks,
    paid,
    left: safeDivide(total - paid, periods, 0),
    lastMonth: Math.min(12, safeDivide(12 * checks.lastCheck, periods, 12)),
  };
}

/** A row's year still to come: its job's checks left and last month (jobChecksLeft); with no
 *  job's schedule (`everyCheck` not read), the year's paydays left, estimated from the month, through
 *  December. `periods` is the year of checks one check is a share of. */
export function rowYearLeft(
  job:
    | (Parameters<typeof jobCheckShare>[0] & {
        payPeriod: PaycheckInput["payPeriod"] | null | undefined;
      })
    | undefined,
  asOfDate: PaycheckInput["asOfDate"],
  periodsPerYear: number,
  everyCheck?: number,
): { checksLeft: number; lastMonth: number; periods: number } {
  if (job?.payPeriod) {
    const checks = jobChecksLeft(job, job.payPeriod, asOfDate, everyCheck);
    const { left: checksLeft, lastMonth, periods } = checks;
    return { checksLeft, lastMonth, periods };
  }
  const elapsed = periodsElapsedYtd(asOfDate, "", null, periodsPerYear);
  const left = Math.max(0, periodsPerYear - elapsed);
  return {
    checksLeft: safeDivide(left, periodsPerYear, 1),
    lastMonth: 12,
    periods: periodsPerYear,
  };
}

/** A row's year from the first day it is paid: what rowYearLeft (with its `everyCheck`) and the
 *  months say the day before `startsOn`, or all of `asOfDate`'s year when that isn't inside it.
 *  `eve`: that day before. */
export function rowYearFromStart(
  job: Parameters<typeof rowYearLeft>[0],
  asOfDate: PaycheckInput["asOfDate"],
  periodsPerYear: number,
  startsOn: string | null,
  everyCheck?: number,
): ReturnType<typeof rowYearLeft> & {
  monthsElapsed: number;
  eve: PaycheckInput["asOfDate"] | null;
} {
  if (startsOn !== null && startsOn > `${asOfDate.getFullYear()}-01-01`) {
    const eve = payCalendarDayOf(addDays(startsOn, -1));
    return {
      ...rowYearLeft(job, eve, periodsPerYear, everyCheck),
      monthsElapsed: monthsElapsedYtd(eve),
      eve,
    };
  }
  const year = rowYearLeft(job, asOfDate, periodsPerYear, everyCheck);
  const checksLeft = job?.payPeriod
    ? jobCheckShare(job, job.payPeriod, asOfDate, { everyCheck }).share
    : 1;
  return { ...year, checksLeft, monthsElapsed: 0, eve: null };
}
