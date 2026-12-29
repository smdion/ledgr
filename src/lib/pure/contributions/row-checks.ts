/** How many of a job's checks a row's yearly money covers. Every payday is an ordinary check, a
 *  27th biweekly (or 53rd weekly) one too. */
import type { ContributionMethod } from "@/lib/config/enum-values";
import type { CheckBasis } from "@/lib/pure/paycheck/year-paydays";
import { jobCheckBasis } from "@/lib/pure/paycheck/paycheck-input";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import type { PayCalendarDay } from "@/lib/utils/date";

type ByMethod = { contributionMethod?: ContributionMethod | null };

/** Whether a row's amount is per check: a set amount, or a percent of pay (an absent method's). */
export const isPaidByCheck = ({ contributionMethod }: ByMethod) =>
  contributionMethod == null ||
  contributionMethod === "percent_of_salary" ||
  contributionMethod === "fixed_per_period";

/** The checks a row's yearly money (computeAnnualContribution) covers, so one check takes that money
 *  ÷ these: a percent of a year's salary, the salary divisor; a per-check amount × the pay schedule's
 *  periods, those periods; an amount typed for the month or the year, the year's paydays. */
export function coveredChecks(row: ByMethod, basis: CheckBasis): number {
  if (!isPaidByCheck(row)) return basis.paydays;
  return row.contributionMethod === "fixed_per_period"
    ? basis.periodsPerYear
    : basis.salaryDivisor;
}

/** coveredChecks on a row's job in `asOf`'s year; undefined with no job on a pay schedule. */
export const rowCoveredChecks = (
  row: ByMethod,
  job: Parameters<typeof jobCheckBasis>[0] | undefined,
  asOf: Date,
): number | undefined =>
  job?.payPeriod ? coveredChecks(row, jobCheckBasis(job, asOf)) : undefined;

/** A row's checks on its job this year (jobChecksLeft), each a share of its covered checks. */
export const rowChecksLeft = (
  row: ByMethod,
  job: Parameters<typeof jobCheckBasis>[0],
  payPeriod: Parameters<typeof jobChecksLeft>[1],
  asOf: PayCalendarDay,
) => jobChecksLeft(job, payPeriod, asOf, rowCoveredChecks(row, job, asOf));
