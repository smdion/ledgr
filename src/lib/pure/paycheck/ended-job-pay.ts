/** A job's pay through a day this year: the checks it paid by then and a bonus paid by then. An
 *  ended job's year (to its last day: Paycheck's ended-job year, the Projection's year-0 wages)
 *  and the current year's pay so far (Net Worth's contribution rate) read it. */
import { getPeriodsPerYear } from "../../config/pay-periods";
import type { PayCalendarDay } from "../../utils/date";
import { bonusCheckNumber, bonusOnSchedule } from "./bonus-check";
import { checksPaidYtd, countPeriodsElapsed } from "./pay-periods-in-year";
import { type JobForPaycheckInput, jobScheduleDates } from "./paycheck-input";
import { checkShare, salaryDivisor } from "./year-paydays";
import { yearOtherPay } from "./paycheck-lines";
import type { EarningLine } from "./paycheck.types";

/** A job's pay calendar and bonus date, from its Salary Profile entry. */
export type EndedJobCalendar = Pick<
  JobForPaycheckInput,
  "salaryDivisor" | "anchorPayDate" | "bonusMonth" | "bonusDayOfMonth"
> & { payPeriod: NonNullable<JobForPaycheckInput["payPeriod"]> };

/** Its calendar, its start and its last day (date-only, YYYY-MM-DD, as stored; none: running). */
export type PayJob = EndedJobCalendar &
  Pick<JobForPaycheckInput, "startDate" | "endDate">;
type EndedJob = PayJob & { endDate: string };

/** Its Salary Profile pay: base salary, this year's bonus and its other pay per check. */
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
    anchorPayDate: dates.anchorPayDate,
  };
  const checks = checksPaidYtd(
    day,
    job.payPeriod,
    dates.anchorPayDate,
    getPeriodsPerYear(job.payPeriod),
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
    bonusOn <= countPeriodsElapsed(day, job.payPeriod, dates.anchorPayDate);
  const { bonusUndated } = bonusOnSchedule(bonusCalendar, bonusGross);
  return { checks, salaryDivisor: divisor, bonusPaid, bonusUndated };
}

/** An ended job's checks through its last day (`jobChecksThrough`). */
export function endedJobChecks(job: EndedJob, bonusGross: number) {
  return jobChecksThrough(job, bonusGross, jobScheduleDates(job).endDate!);
}

/** A job's pay so far: salary × its checks paid through `day` ÷ its divisor, and its bonus once
 *  paid (`jobChecksThrough`). Salary and bonus are the year's, as the year's gross counts them. */
export function jobPaySoFar(
  job: PayJob,
  pay: { salary: number; bonus: number },
  day: PayCalendarDay,
): number {
  const {
    checks,
    salaryDivisor: divisor,
    bonusPaid,
  } = jobChecksThrough(job, pay.bonus, day);
  return pay.salary * checkShare(checks, divisor) + (bonusPaid ? pay.bonus : 0);
}

/** Its checks (`endedJobChecks`) and `wages`: salary × checks ÷ divisor, its bonus when paid,
 *  and its federal-taxable other pay on those checks (Paycheck's federal wages before pre-tax). */
export function endedJobPay(job: EndedJob, terms: EndedJobTerms) {
  const paid = endedJobChecks(job, terms.bonusGross);
  const { checks, salaryDivisor: divisor, bonusPaid } = paid;
  const { otherFederalTaxable } = yearOtherPay(terms.earnings, checks);
  const bonus = bonusPaid ? terms.bonusGross : 0;
  const salary = terms.salary * checkShare(checks, divisor);
  return { ...paid, wages: salary + bonus + otherFederalTaxable };
}
