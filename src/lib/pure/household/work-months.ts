/**
 * The plan's job years: a retirement year that earners leave partway through (UD-02) and their
 * work months in it, and year 0's wages of jobs already over. Each contribution row's part of a
 * later year is cap-request.ts's partYearFields.
 */
import { roundToCents, sumBy } from "@/lib/utils/math";
import { calendarYear } from "@/lib/utils/date";
import type { JobRef } from "@/lib/pure/contributions/contribution-rows";
import {
  type EndedJobCalendar,
  type EndedJobTerms,
} from "@/lib/pure/paycheck/ended-job-pay";
import { hasJobEnded, type JobLike } from "./profiles";
import { lastJobBefore, planMonths, workEnds } from "./job-pay";

/** A retirement year after the as-of year that earners leave partway through: its calendar year,
 *  the people whose last day at work is in it (`leavers`), and the jobs whose months their rows
 *  count. */
export type SplitYear = {
  year: number;
  leavers: readonly number[];
  jobs: readonly (JobRef & JobLike)[];
};

/** An ended job's Salary Profile entry: its pay (`endedJobPay`'s terms) and its pay calendar. */
export type EndedJobComp = EndedJobTerms & {
  calendar: EndedJobCalendar;
};

/** An ended job's year-0 wages, whether its bonus has no month, and `grossOnly`: its pay before
 *  its pre-tax money, as Paycheck couldn't price it. */
export type EndedJobWages = {
  wages: number;
  bonusUndated: boolean;
  grossOnly: boolean;
};

/** Year 0's pay (`payOf`) of each person's jobs that ended in it before `today`, which the plan's
 *  own jobs leave out. Named: a job with no Salary Profile entry (`unpaid`, adds none), one whose
 *  bonus has no month (`undatedBonus`) and one priced before pre-tax money (`grossOnly`). */
function wagesOfEndedJobs<J extends JobLike & { id: number }>(
  jobs: readonly J[],
  { asOf, today }: PlanDates,
  payOf: (job: J & { endDate: string }) => EndedJobWages | undefined,
) {
  const year = asOf.getFullYear();
  const ended = jobs.flatMap((j) =>
    !j.isSpeculative &&
    j.endDate &&
    calendarYear(j.endDate) === year &&
    hasJobEnded(j, today)
      ? [{ ...j, endDate: j.endDate }]
      : [],
  );
  const paid = ended.map((j) => ({ ...j, pay: payOf(j) }));
  const priced = paid.flatMap(({ pay, ...j }) => (pay ? [{ ...j, pay }] : []));
  const pay = [...new Set(priced.map((j) => j.personId))].flatMap((id) => {
    const sum = sumBy(
      priced.filter((j) => j.personId === id),
      (j) => j.pay.wages,
    );
    return sum > 0 ? [[id, roundToCents(sum)] as const] : [];
  });
  return {
    pay,
    unpaid: paid.filter((j) => j.pay === undefined),
    undatedBonus: priced.filter((j) => j.pay.bonusUndated),
    grossOnly: priced.filter((j) => j.pay.grossOnly),
  };
}

/** The plan's first day (its balances' date) and today, which its jobs are read against. */
type PlanDates = { asOf: Date; today: Date };

/** The retirement year split for each person whose last planned job ends in it (`splitYear`, and
 *  `splitMonths`' work months: from the year's first month in the plan to their last day at
 *  work), year 0's wages of ended jobs, and those jobs to name in notes. */
export function jobYears<J extends JobLike & { id: number }>(
  planned: SplitYear["jobs"],
  jobs: readonly J[],
  dates: PlanDates & { withdrawalsStartYear: number },
  endedPayOf: (job: J & { endDate: string }) => EndedJobWages | undefined,
) {
  const { withdrawalsStartYear, asOf } = dates;
  const months = planMonths(withdrawalsStartYear, asOf);
  const split = [...new Set(planned.map((j) => j.personId))].flatMap((id) => {
    const own = planned.filter((j) => j.personId === id);
    const lastDay = lastJobBefore(own, withdrawalsStartYear)?.endDate;
    if (!lastDay || calendarYear(lastDay) !== withdrawalsStartYear) return [];
    return [[id, workEnds(own, months) - months.start] as const];
  });
  const ended = wagesOfEndedJobs(jobs, dates, endedPayOf);
  // Year 0's rows keep their checks left (withLeftThisYear), counted through each job's end.
  const splitYear: SplitYear | undefined =
    withdrawalsStartYear > asOf.getFullYear() && split.length > 0
      ? {
          year: withdrawalsStartYear,
          leavers: split.map(([id]) => id),
          jobs: planned,
        }
      : undefined;
  return {
    splitYear,
    splitMonths: {
      ...(split.length > 0 && {
        retirementYearWorkMonths: Object.fromEntries(split),
      }),
      ...(ended.pay.length > 0 && {
        firstYearWagesBefore: Object.fromEntries(ended.pay),
      }),
    },
    unpricedJobs: ended.unpaid,
    undatedBonusJobs: ended.undatedBonus,
    grossOnlyJobs: ended.grossOnly,
  };
}
