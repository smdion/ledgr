/** How many of a job's checks a row's yearly money covers. Every payday is an ordinary check, a
 *  27th biweekly (or 53rd weekly) one too. */
import type {
  ContributionMethod,
  EmployerMatchType,
} from "@/lib/config/enum-values";
import type { CheckBasis } from "@/lib/pure/paycheck/year-paydays";
import { jobCheckBasis } from "@/lib/pure/paycheck/paycheck-input";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import type { PayCalendarDay } from "@/lib/utils/date";
import type { AccountMoney } from "./account-money-shares";
import { parseEmployerMatch } from "./contribution-amount";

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

/** What turns some checks' share of a row's own yearly money into their share of its employer's: 1,
 *  but a flat yearly amount is spread over the year's paydays, whatever the row's own covers. */
export function employerSpread(
  row: ByMethod & { employerMatchType: EmployerMatchType | null },
  job: Parameters<typeof rowCoveredChecks>[1],
  asOf: Date,
): number {
  const isFlat =
    parseEmployerMatch(row.employerMatchType, 0, 0).kind === "flat";
  if (!isFlat || !job?.payPeriod) return 1;
  const basis = jobCheckBasis(job, asOf);
  return coveredChecks(row, basis) / basis.paydays;
}

/** A share of a row's year, for its own money and its employer's (`spread`, employerSpread). */
export const sharesBySide = (share: number, spread: number): AccountMoney => ({
  contributions: share,
  employerMatch: share * spread,
});

/** A row's checks on its job this year (jobChecksLeft), each a share of its covered checks. */
export const rowChecksLeft = (
  row: ByMethod,
  job: Parameters<typeof jobCheckBasis>[0],
  payPeriod: Parameters<typeof jobChecksLeft>[1],
  asOf: PayCalendarDay,
) => jobChecksLeft(job, payPeriod, asOf, rowCoveredChecks(row, job, asOf));
