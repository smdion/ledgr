/** A year's extra payday (a 27th or 53rd check): the checks a row's yearly money covers, and
 *  whether a check past them takes nothing from it. */
import type { ContributionMethod } from "@/lib/config/enum-values";
import type { CapPassed } from "./contribution-caps";
import type { CapRow } from "./contribution-caps.types";
import type { CheckBasis } from "@/lib/pure/paycheck/year-paydays";
import { getLimitGroup } from "@/lib/config/account-types";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import { jobCheckBasis } from "@/lib/pure/paycheck/paycheck-input";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import type { PayCalendarDay } from "@/lib/utils/date";

type ByMethod = { contributionMethod?: ContributionMethod | null };

/** The checks a row's yearly money covers. */
const coveredChecksOf = (row: ByMethod, basis: CheckBasis) =>
  row.contributionMethod === "fixed_per_period"
    ? basis.periodsPerYear
    : basis.salaryDivisor;

/** Whether a row's amount is per check: a set amount, or a percent of pay (an absent method's). */
export const isPaidByCheck = ({ contributionMethod }: ByMethod) =>
  contributionMethod == null ||
  contributionMethod === "percent_of_salary" ||
  contributionMethod === "fixed_per_period";

/** The covered checks of a row that an extra payday adds money to: paid by its own job's checks, in
 *  no IRS limit group. Undefined for any other row, and in a year with no payday past the pay
 *  schedule's periods. */
export function everyCheckOf(
  row: Parameters<typeof isPaidThroughPayroll>[0] &
    Pick<CapRow, "accountType"> &
    ByMethod,
  job: Parameters<typeof jobCheckBasis>[0] | undefined,
  asOf: Date,
): number | undefined {
  if (row.jobId === null || !job?.payPeriod) return undefined;
  if (getLimitGroup(row.accountType) || !isPaidByCheck(row)) return undefined;
  if (!isPaidThroughPayroll(row)) return undefined;
  const basis = jobCheckBasis(job, asOf);
  const { periodsPerYear, paydays = periodsPerYear } = basis;
  return paydays > periodsPerYear ? coveredChecksOf(row, basis) : undefined;
}

/** A row's checks on its job this year (jobChecksLeft), an extra payday counted for a row it adds
 *  to (everyCheckOf). */
export const rowChecksLeft = (
  row: Parameters<typeof everyCheckOf>[0],
  job: Parameters<typeof jobCheckBasis>[0],
  payPeriod: Parameters<typeof jobChecksLeft>[1],
  asOf: PayCalendarDay,
) => jobChecksLeft(job, payPeriod, asOf, everyCheckOf(row, job, asOf));

/** A row's covered checks (a fixed per-check amount: the periods; the rest: the divisor), and, for
 *  a row in an IRS limit group (the cap pass's `cap`), that its checks past them take nothing, as
 *  the cap pass counts only the schedule's periods; none when the year has no check past them. */
export function extraCheckFields(
  row: CapPassed & { contributionMethod: ContributionMethod | null },
  basis: CheckBasis,
) {
  const coveredChecks = coveredChecksOf(row, basis);
  if (basis.paydays === undefined || basis.paydays <= coveredChecks) return {};
  return { extraCheck: { coveredChecks, takesNothing: row.cap !== undefined } };
}
