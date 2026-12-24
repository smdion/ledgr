/** Household monthly take-home on the active Salary Profile's settings: the paychecks a month the
 *  budget counts, and the extra paychecks it keeps in the budget. */
import { type ExtraPaycheckJob, keptExtraPaycheck } from "./extra-paycheck-pay";

type Earner<Job = unknown> = {
  job?: Job;
  paycheck?: { netPay: number; periodsPerYear: number } | null;
  budgetPerMonth?: number | null;
};

/** Each person with a job and a paycheck: the job, its net pay and its paychecks a month. */
const earnersOf = <Job>(people: readonly Earner<Job>[]) =>
  people.flatMap(({ job, paycheck, budgetPerMonth }) => {
    if (!paycheck || !job) return [];
    const { netPay, periodsPerYear } = paycheck;
    return [{ job, netPay, perMonth: budgetPerMonth ?? periodsPerYear / 12 }];
  });

/**
 * Household monthly take-home: each job's net pay × the paychecks per month the budget
 * counts (the same take-home as buildPayrollBreakdown). Null when no one has a paycheck.
 */
export function netMonthlyTakeHome(data: {
  people: readonly Earner[];
}): number | null {
  const earners = earnersOf(data.people);
  if (earners.length === 0) return null;
  return earners.reduce((sum, e) => sum + e.netPay * e.perMonth, 0);
}

/** The household's take-home in one month (`YYYY-MM-01`): the monthly take-home plus the `extra`
 *  paychecks the budget keeps that land in it. `income` is null when no one has a paycheck. */
export function takeHomeInMonth(
  people: readonly Earner<ExtraPaycheckJob | null>[],
  month: string,
): { income: number | null; extra: number } {
  const regular = netMonthlyTakeHome({ people });
  const extra = earnersOf(people).reduce(
    (sum, e) => sum + keptExtraPaycheck(e.job, e, month),
    0,
  );
  return { income: regular === null ? null : regular + extra, extra };
}
