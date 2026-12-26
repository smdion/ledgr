/** The current year's pay so far, as Net Worth's contribution rate divides by it, and its share
 *  of the year, as the year-over-year comparison prorates flows by it. */
import { PAY_PERIOD_CONFIG } from "@/lib/config/pay-periods";
import { jobPaySoFar, type PayJob } from "@/lib/pure/paycheck/ended-job-pay";
import {
  checksPaidYtd,
  periodsBeforeStart,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { jobScheduleDates } from "@/lib/pure/paycheck/paycheck-input";
import {
  type PersonYearIncome,
  yearIncomeTotal,
} from "@/lib/pure/household/year-income";
import type { PayCalendarDay } from "@/lib/utils/date";
import { safeDivide } from "@/lib/utils/math";

/** A person's counted job this year (`countedJobs`) with its Salary Profile calendar. */
type CountedJob = Omit<PayJob, "payPeriod"> & {
  id: number;
  personId: number;
  payPeriod: PayJob["payPeriod"] | null | undefined;
};

/**
 * Each person's pay for the year (the year's gross income counts the same salary, bonus and
 * other pay) through `day`, on their counted job's calendar (`jobPaySoFar`). Null when a person
 * with pay has no counted job with a pay schedule to time it.
 */
export function householdPaySoFar(
  perPerson: readonly {
    person: { id: number };
    income: PersonYearIncome | null;
  }[],
  jobs: readonly CountedJob[],
  day: PayCalendarDay,
): number | null {
  let total = 0;
  for (const { person, income } of perPerson) {
    if (!income || yearIncomeTotal(income) === 0) continue;
    const job = jobs.find((j) => j.personId === person.id);
    if (!job?.payPeriod) return null;
    const terms = { ...income, bonusGross: income.bonus };
    total += jobPaySoFar({ ...job, payPeriod: job.payPeriod }, terms, day);
  }
  return total;
}

/** The share of the year's checks paid by `day`, weighted across jobs by each one's year of
 *  pay (`payOf`: salary, bonus and cash other pay). */
export function paidShareOfYear<J extends CountedJob>(
  jobs: readonly J[],
  payOf: (job: J) => number | undefined,
  day: PayCalendarDay,
): number {
  let totalSalary = 0;
  let weightedRatio = 0;
  for (const job of jobs) {
    // No pay recorded (or an unknown pay period): no schedule, so left out.
    const pay = payOf(job);
    if (job.payPeriod == null || !pay) continue;
    const ppy = PAY_PERIOD_CONFIG[job.payPeriod].periodsPerYear;
    // Out of the checks this job pays this year, so YTD ÷ ratio is the year's total.
    const anchor = jobScheduleDates(job).anchorPayDate;
    const paid = checksPaidYtd(day, job.payPeriod, anchor, ppy, job.startDate);
    const thisYear =
      ppy - periodsBeforeStart(day, job.payPeriod, anchor, job.startDate);
    const ratio = safeDivide(paid, thisYear, 0);
    weightedRatio += ratio * pay;
    totalSalary += pay;
  }
  return safeDivide(weightedRatio, totalSalary, 0);
}
