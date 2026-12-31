/** Where an extra paycheck sent to savings goes: a month's fund splits, each fund's deposits ahead,
 *  and a year's money. */
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
  type JobDays,
} from "./extra-paycheck-months";
import { extraPaycheckIn } from "./extra-paycheck-pay";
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
      (ExtraPaycheckSplitRules & { enabled?: boolean }) | null | undefined;
    /** Its net pay per check today; null when Ledgr can't work it out. */
    netPay?: { perCheck: number | null };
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

/** One job's extra paychecks ahead: `monthDates` are the months (`YYYY-MM-01`) they land in, and
 *  `netPay` its net pay per check today, null when Ledgr can't work it out. */
type JobAhead = {
  personName: string;
  routing: ExtraPaycheckSplitRules & {
    yearlyGrowth?: Parameters<typeof extraPaycheckIn>[2];
  };
  netPay: number | null;
  monthDates: readonly string[];
};

/** What one fund gets from a month's extra paychecks. */
export type ExtraPaycheckDeposit = {
  goalId: number;
  /** The month, `YYYY-MM-01`. */
  transactionDate: string;
  amount: number;
  /** Whose paycheck it is. */
  description: string;
};

/** Each active fund's deposits from Savings-mode `jobs`, one a month in whole cents. A job with no
 *  net pay plans none, never $0 ones. */
export function extraPaycheckDeposits(
  jobs: readonly JobAhead[],
  activeFunds: ReadonlySet<number>,
  thisYear: number,
): ExtraPaycheckDeposit[] {
  const deposits = new Map<string, ExtraPaycheckDeposit>();
  for (const { routing, netPay, monthDates, personName } of jobs) {
    if (netPay === null) continue;
    for (const transactionDate of monthDates) {
      const check = extraPaycheckIn(
        transactionDate,
        { netPay, thisYear },
        routing.yearlyGrowth,
      );
      for (const split of extraPaycheckSplits(routing, transactionDate) ?? []) {
        if (!activeFunds.has(split.goalId)) continue;
        const key = `${split.goalId}:${transactionDate}`;
        const others = deposits.get(key);
        const share = (check * split.pct) / 100;
        const amount = others ? others.amount + share : share;
        deposits.set(key, {
          goalId: split.goalId,
          transactionDate,
          amount: Math.round(amount * 100) / 100,
          description: personName,
        });
      }
    }
  }
  return [...deposits.values()];
}

/**
 * A year's extra-paycheck money routed to savings: each Savings-mode job's 3-payday months inside
 * its own days that a rule or their own splits cover, times its net pay per check today. A job with
 * such months and no net pay adds nothing and is named in `noNetPay`, never counted as $0 unnamed.
 */
export function extraPaycheckSavingsForYear(
  jobs: readonly RoutedJob[],
  year: number,
): { total: number; noNetPay: string[] } {
  let total = 0;
  const noNetPay: string[] = [];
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
    const netPay = job.netPay?.perCheck ?? null;
    if (netPay === null) noNetPay.push(job.employerName);
    else total += months * Math.max(netPay, 0);
  }
  return { total, noNetPay };
}
