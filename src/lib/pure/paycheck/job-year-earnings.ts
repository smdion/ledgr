/** One job's year as its paycheck pays it: what the shown job, one held beside it and one that ended
 *  this year all read. */
import { computeAnnualEarnings } from "@/lib/pure/household/household-income";
import { type JobYear, paidThrough } from "@/lib/pure/household/income-by-view";
import type { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import type {
  ContributionAccountInput,
  DeductionLine,
} from "@/lib/pure/paycheck/paycheck.types";

/** A job's checks inside the year (the year schedule's rows from its start to its last day, the
 *  bonus row when paid inside them) and their earnings. */
export function jobYearEarnings(job: {
  salary: number;
  divisor: number;
  paycheck: ReturnType<typeof calculatePaycheck>;
  contributionAccounts: ContributionAccountInput[];
  deductions: DeductionLine[];
}): JobYear {
  const { paycheck } = job;
  const jobChecks = paycheck.yearSchedule.filter(
    (p) => !p.beforeStart && !p.afterEnd,
  );
  const earnings = computeAnnualEarnings({
    salary: job.salary,
    salaryDivisor: job.divisor,
    paycheck,
    contributionAccounts: job.contributionAccounts,
    deductions: job.deductions,
    checks: jobChecks.length,
    bonusPaid: jobChecks.some((p) => p.bonusGross !== 0),
  });
  const paid = paidThrough(paycheck, job.salary, paycheck.periodsPerYear);
  return { earnings, paid };
}
