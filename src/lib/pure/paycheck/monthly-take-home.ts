/** Household monthly take-home on the active Salary Profile's settings: the paychecks a month the
 *  budget counts, and the extra paychecks it keeps in the budget. */
import { type ExtraPaycheckJob, keptExtraPaycheck } from "./extra-paycheck-pay";

type Earner<Job = unknown> = {
  job?: Job;
  paycheck?: { netPay: number; periodsPerYear: number } | null;
  budgetPerMonth?: number | null;
};

/** The paychecks a month the budget counts: the job's budget setting, else the year's paydays over 12. */
export const checksPerMonth = (
  periodsPerYear: number,
  budgetPerMonth: number | null | undefined,
) => budgetPerMonth ?? periodsPerYear / 12;

/** Each person with a job and a paycheck: the job, its net pay and its paychecks a month. */
const earnersOf = <Job>(people: readonly Earner<Job>[]) =>
  people.flatMap(({ job, paycheck, budgetPerMonth }) => {
    if (!paycheck || !job) return [];
    const { netPay, periodsPerYear } = paycheck;
    return [
      { job, netPay, perMonth: checksPerMonth(periodsPerYear, budgetPerMonth) },
    ];
  });

/** Each person with a job and a paycheck, with the paychecks a month the budget counts and their
 *  monthly take-home: their net pay × those. */
export function monthlyTakeHomes<Person extends Earner>(
  people: readonly Person[],
): { person: Person; perMonth: number; monthly: number }[] {
  return people.flatMap((person) =>
    earnersOf([person]).map(({ netPay, perMonth }) => ({
      person,
      perMonth,
      monthly: netPay * perMonth,
    })),
  );
}

/**
 * Household monthly take-home: the sum of each earner's monthly take-home. Budget's income
 * breakdown, its summary and Savings' money left read it. Null when no one has a paycheck.
 */
export function netMonthlyTakeHome(data: {
  people: readonly Earner[];
}): number | null {
  const takeHomes = monthlyTakeHomes(data.people);
  if (takeHomes.length === 0) return null;
  return takeHomes.reduce((sum, t) => sum + t.monthly, 0);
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
