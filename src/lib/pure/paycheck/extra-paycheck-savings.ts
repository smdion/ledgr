/** Where an extra paycheck sent to savings goes: a month's fund splits, and a year's money. */
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
  type JobDays,
} from "./extra-paycheck-months";
import { type FirstCheckEarly, payCalendarFrom } from "./pay-periods-in-year";

type Splits = readonly { goalId: number; pct: number }[];

/** A routing's rules (each from its first month through its last, null for no end) and the months
 *  set on their own. */
export type ExtraPaycheckSplitRules<S extends Splits = Splits> = {
  rules?: { from: string; to: string | null; splits: S }[];
  overrides?: { month: string; splits: S }[];
};

type RoutedJob = JobDays &
  FirstCheckEarly & {
    employerName: string;
    payPeriod: string | null;
    anchorPayDate: string | null;
    extraPaycheckRouting:
      | (ExtraPaycheckSplitRules & {
          enabled?: boolean;
          baseNetPayPerCheck?: number;
        })
      | null
      | undefined;
  };

/** The fund splits of `month`'s (`YYYY-MM…`) extra paycheck: the month's own, else those of the
 *  first rule that covers it. Null: nothing covers the month, so its check is not assigned. */
export function extraPaycheckSplits<S extends Splits>(
  { rules = [], overrides = [] }: ExtraPaycheckSplitRules<S>,
  month: string,
): S | null {
  const key = month.slice(0, 7);
  const covering =
    overrides.find((o) => o.month === key) ??
    rules.find((r) => key >= r.from && (r.to === null || key <= r.to));
  return covering?.splits ?? null;
}

/**
 * A year's extra-paycheck money routed to savings: each Savings-mode job's 3-payday months inside
 * its own days that a rule or their own splits cover, times its saved base net pay per check. A job
 * with such months and no saved base adds nothing and is named in `noBasePay`, never counted as $0
 * unnamed.
 */
export function extraPaycheckSavingsForYear(
  jobs: readonly RoutedJob[],
  year: number,
): { total: number; noBasePay: string[] } {
  let total = 0;
  const noBasePay: string[] = [];
  for (const job of jobs) {
    const routing = job.extraPaycheckRouting;
    if (!routing || !job.payPeriod || !job.anchorPayDate) continue;
    if (isExtraPaycheckBudgetMode(routing)) continue;
    const months = getExtraPaycheckMonthKeys(
      payCalendarFrom(job.anchorPayDate, job),
      job.payPeriod,
      `${year}-01-01`,
      12,
      job,
    ).filter((month) => extraPaycheckSplits(routing, month) !== null).length;
    if (months === 0) continue;
    const base = routing.baseNetPayPerCheck;
    if (base === undefined) noBasePay.push(job.employerName);
    else total += months * Math.max(base, 0);
  }
  return { total, noBasePay };
}
