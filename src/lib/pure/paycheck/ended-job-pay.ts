/** A job's pay through a day this year: the checks it paid by then and a bonus paid by then. An
 *  ended job's year (to its last day: Paycheck's ended-job year, the Projection's year-0 wages)
 *  and the current year's pay so far (Net Worth's contribution rate, Contributions' Year to date) read it. */
import type { PayCalendarDay } from "../../utils/date";
import { bonusCheckNumber, bonusOnSchedule } from "./bonus-check";
import { checksPaidYtd, countPeriodsElapsed } from "./pay-periods-in-year";
import {
  type JobForPaycheckInput,
  type JobSchedule,
  jobScheduleDates,
} from "./paycheck-input";
import { checkShare, salaryDivisor } from "./year-paydays";
import { yearOtherPay } from "./paycheck-lines";
import type { EarningLine } from "./paycheck.types";

/** A job's pay calendar and bonus date, from its Salary Profile entry. */
export type EndedJobCalendar = Pick<
  JobForPaycheckInput,
  "salaryDivisor" | "anchorPayDate" | "bonusMonth" | "bonusDayOfMonth"
> & { payPeriod: NonNullable<JobForPaycheckInput["payPeriod"]> };

/** Its calendar, a January check paid early, its start and its last day (date-only, YYYY-MM-DD, as
 *  stored; none: running). */
export type PayJob = EndedJobCalendar & JobSchedule;
type EndedJob = PayJob & { endDate: string };

/** A job's Salary Profile pay: base salary, this year's bonus and its other pay per check. */
export type EndedJobTerms = {
  salary: number;
  bonusGross: number;
  earnings: readonly EarningLine[];
};

/**
 * Its checks from the year's start (or its own) through `day`, its salary divisor, and whether
 * its bonus is paid by then: on the check bonusCheck puts it (an undated one: the last check, or
 * none for a job ending this year).
 */
export function jobChecksThrough(
  job: PayJob,
  bonusGross: number,
  day: PayCalendarDay,
) {
  const dates = jobScheduleDates(job);
  const calendar = {
    asOfDate: day,
    payPeriod: job.payPeriod,
    payCalendar: dates.payCalendar,
  };
  const checks = checksPaidYtd(
    day,
    job.payPeriod,
    dates.payCalendar,
    job.startDate,
  );
  const divisor = salaryDivisor({
    ...calendar,
    ...(job.salaryDivisor ? { salaryDivisor: job.salaryDivisor } : {}),
  });
  const bonusCalendar = {
    ...calendar,
    startDate: dates.startDate,
    endDate: dates.endDate,
    bonusMonth: job.bonusMonth ?? null,
    bonusDayOfMonth: job.bonusDayOfMonth ?? null,
  };
  const bonusOn = bonusCheckNumber(bonusCalendar, bonusGross);
  const bonusPaid =
    bonusOn !== null &&
    bonusOn <= countPeriodsElapsed(day, job.payPeriod, dates.payCalendar);
  const { bonusUndated } = bonusOnSchedule(bonusCalendar, bonusGross);
  return { checks, salaryDivisor: divisor, bonusPaid, bonusUndated };
}

/** An ended job's checks through its last day (`jobChecksThrough`). */
export function endedJobChecks(job: EndedJob, bonusGross: number) {
  return jobChecksThrough(job, bonusGross, jobScheduleDates(job).endDate!);
}

/** A job's pay on `checks` of its checks: salary × checks ÷ its divisor, its bonus when paid and
 *  its other pay on them (yearOtherPay). `gross` adds the cash other pay (Total compensation,
 *  gross income), `limitPay` the federal-taxable (IRC 219, 415(c) compensation). */
export function payOnChecks(
  terms: EndedJobTerms,
  checks: number,
  divisor: number,
  bonusPaid: boolean,
) {
  const salary = terms.salary * checkShare(checks, divisor);
  const bonus = bonusPaid ? terms.bonusGross : 0;
  const other = yearOtherPay(terms.earnings, checks);
  return {
    salary,
    bonus,
    ...other,
    gross: salary + bonus + other.otherCashPay,
    limitPay: salary + bonus + other.otherFederalTaxable,
  };
}

/** A job's pay in `day`'s year through that day (payOnChecks): its checks paid by then, or by its
 *  last day when that is earlier, and its bonus once paid (`jobChecksThrough`). Through December
 *  31 it is the job's whole year, as Paycheck and Taxes count it. */
export function jobPayThrough(
  job: PayJob,
  terms: EndedJobTerms,
  day: PayCalendarDay,
) {
  const { startDate, endDate } = jobScheduleDates(job);
  const last = endDate && endDate < day ? endDate : day;
  const paid = jobChecksThrough(job, terms.bonusGross, last);
  const { checks, salaryDivisor: divisor, bonusPaid } = paid;
  // In a year before its start the job's calendar has paydays too, but none of them are its own.
  return startDate <= day
    ? payOnChecks(terms, checks, divisor, bonusPaid)
    : payOnChecks(terms, 0, divisor, false);
}

/** Its checks (`endedJobChecks`) and `wages`: its pay on them (payOnChecks' `limitPay`, Paycheck's
 *  federal wages before pre-tax). */
export function endedJobPay(job: EndedJob, terms: EndedJobTerms) {
  const paid = endedJobChecks(job, terms.bonusGross);
  const { checks, salaryDivisor: divisor, bonusPaid } = paid;
  const wages = payOnChecks(terms, checks, divisor, bonusPaid).limitPay;
  return { ...paid, wages };
}
