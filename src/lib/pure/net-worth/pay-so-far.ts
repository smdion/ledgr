/** The current year's pay so far, as Net Worth's contribution rates divide by it, and the share of
 *  the year's checks paid, as the year-over-year comparison prorates recorded flows by it. */
import { jobPayThrough } from "@/lib/pure/paycheck/ended-job-pay";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import {
  type PersonYearIncome,
  yearIncomeTotal,
} from "@/lib/pure/household/year-income";
import { type PayCalendarDay, payCalendarDayOf } from "@/lib/utils/date";
import { safeDivide, sumBy } from "@/lib/utils/math";

/** Each person's income for the year (`yearGrossIncome`). */
type PerPerson = readonly { income: PersonYearIncome | null }[];

/** A typed year's pay so far: its salary for the share of the year's salary the jobs have paid by
 *  `day`, and its bonus once one of them has paid its own. */
function typedPaySoFar(
  { salary, bonus, jobs }: PersonYearIncome,
  day: PayCalendarDay,
): number {
  const yearEnd = payCalendarDayOf(`${day.getUTCFullYear()}-12-31`);
  const paidBy = (on: PayCalendarDay) =>
    sumBy(jobs, ({ job, terms }) => jobPayThrough(job, terms, on).salary);
  const bonusPaid = jobs.some(
    ({ job, terms }) =>
      jobPayThrough(job, { ...terms, bonusGross: bonus }, day).bonus > 0,
  );
  const share = safeDivide(paidBy(day), paidBy(yearEnd), 0);
  return salary * share + (bonusPaid ? bonus : 0);
}

/**
 * Each person's pay for the year (the year's gross income counts the same jobs, salary, bonus and
 * other pay) through `day`. Null when a person with pay has no job in the year to time it by.
 */
export function householdPaySoFar(
  perPerson: PerPerson,
  day: PayCalendarDay,
): number | null {
  let total = 0;
  for (const { income } of perPerson) {
    if (!income || yearIncomeTotal(income) === 0) continue;
    if (income.jobs.length === 0) return null;
    total += income.typed
      ? typedPaySoFar(income, day)
      : sumBy(
          income.jobs,
          ({ job, terms }) => jobPayThrough(job, terms, day).gross,
        );
  }
  return total;
}

/** The share of the year's checks paid by `day`, across the jobs held in the year: each job's
 *  checks weighed by its salary and bonus, out of the checks it pays this year. 0 before the first
 *  check; null with no job's pay to time the year by. */
export function paidShareOfYear(
  perPerson: PerPerson,
  day: PayCalendarDay,
): number | null {
  let paidPay = 0;
  let yearPay = 0;
  for (const { job, terms } of perPerson.flatMap((p) => p.income?.jobs ?? [])) {
    const pay = terms.salary + terms.bonusGross;
    const { paid, periods, share } = jobChecksLeft(job, job.payPeriod, day);
    paidPay += pay * safeDivide(paid, periods, 0);
    yearPay += pay * share;
  }
  return safeDivide(paidPay, yearPay, null);
}
