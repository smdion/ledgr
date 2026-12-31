/** A year with an unusual number of checks, and the January 1 check that decides it: an employer may
 *  pay that one the December before, a holiday being no payday. */
import { getPeriodsPerYear } from "../../config/pay-periods";
import { utcDayOf } from "../../utils/date";
import type { JobForPaycheckInput, JobSchedule } from "./paycheck-input";
import {
  hasJanuary1Payday,
  payCalendarOf,
  paydaysInYear,
  weeklyPaydaysInYear,
} from "./pay-periods-in-year";

/** The days are `YYYY-MM-DD`. */
export type YearPaycheckCount = {
  year: number;
  count: number;
  /** The pay schedule's usual checks a year: 26 or 52. */
  usual: number;
  firstPayday: string;
  lastPayday: string;
  /** The known payday the calendar is counted from; null: it is counted from the start date. */
  knownPayday: string | null;
  /** The January 1 check to ask about, this year's or the next one's, and whether the person has
   *  said when it is paid. Null: no payday falls on January 1. */
  january: { year: number; answered: boolean } | null;
};

/** What to say of `year`'s checks for a job paid by the week that is held from before the year to its
 *  end. Null when there is nothing to say: the usual count, with no January 1 check at either end. */
export function yearPaycheckCount(
  job: JobSchedule & {
    payPeriod: JobForPaycheckInput["payPeriod"] | null;
    /** jobs.firstCheckOnTimeYear */
    firstCheckOnTimeYear: number | null;
  },
  year: number,
): YearPaycheckCount | null {
  const { payPeriod } = job;
  if (!payPeriod) return null;
  const calendar = payCalendarOf(job);
  const count = weeklyPaydaysInYear(payPeriod, calendar, year);
  if (count === null) return null;
  const startsLater = utcDayOf(new Date(job.startDate)) >= `${year}-01-01`;
  if (startsLater || (job.endDate && job.endDate < `${year}-12-31`))
    return null;
  const usual = getPeriodsPerYear(payPeriod);
  const asked = [year, year + 1].find((y) =>
    hasJanuary1Payday(payPeriod, calendar, y),
  );
  if (asked === undefined && count === usual) return null;
  const paydays = paydaysInYear(payPeriod, calendar, year).map(utcDayOf);
  return {
    year,
    count,
    usual,
    firstPayday: paydays[0]!,
    lastPayday: paydays.at(-1)!,
    knownPayday: job.anchorPayDate
      ? utcDayOf(new Date(job.anchorPayDate))
      : null,
    january:
      asked === undefined
        ? null
        : {
            year: asked,
            answered: [
              job.firstCheckEarlyYear,
              job.firstCheckOnTimeYear,
            ].includes(asked),
          },
  };
}

/** Whether the person has said when the January 1 check is paid, so nothing is left to ask. A year
 *  with no January 1 check has nothing to answer. */
export const isAnswered = ({ january }: Pick<YearPaycheckCount, "january">) =>
  january !== null && january.answered;

/** Whether picking `count` checks for the year says its January 1 check was paid early: one fewer
 *  that year, or one more the year before. */
export const saysPaidEarly = (
  { year, usual }: Pick<YearPaycheckCount, "year" | "usual">,
  january: { year: number },
  count: number,
): boolean => (january.year === year ? count === usual : count > usual);
