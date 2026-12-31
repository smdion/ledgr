/** A year's jobs in each of the header's views: the one split of pay, take-home and withholding by
 *  view. */
import {
  type computeAnnualEarnings,
  sumHouseholdIncome,
} from "@/lib/pure/household/household-income";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import type { PaycheckResult } from "@/lib/pure/paycheck/paycheck.types";
import {
  bonusNetIn,
  type YearTotals,
  yearTotals,
} from "@/lib/pure/paycheck/year-totals";
import { roundToCents, sumBy } from "@/lib/utils/math";

/** Cash pay and take-home, the bonus included and also on its own. */
export type Income = {
  gross: number;
  net: number;
  bonusGross: number;
  bonusNet: number;
};

/** What a run of checks paid, took and withheld, line by line, with how many there were at each
 *  salary. A bonus is on its own lines. */
export type PaidChecks = YearTotals & {
  bonusNet: number;
  checks: { salary: number; count: number }[];
};

/** A job's year, priced on one set of contributions: its checks from its start to its last day or
 *  December 31. */
export type JobYear = {
  /** What the return and the Dashboard's income read. */
  earnings: ReturnType<typeof computeAnnualEarnings>;
  paid: PaidChecks;
};

/** One job's year for the views. Each prices the same checks on its own contributions. */
export type JobPayYear = {
  /** At today's contribution rates all year; null: the job isn't held today. */
  projected: JobYear | null;
  /** On the money in and what is to come. */
  yearEnd: JobYear;
  /** Its checks paid by today, on the money they put in. */
  soFar: PaidChecks;
};

/** A job's first `periods` checks of the year, a bonus on one of them included. */
export function paidThrough(
  paycheck: Pick<PaycheckResult, "yearSchedule" | "bonusEstimate">,
  salary: number,
  periods: number,
): PaidChecks {
  const paid = yearTotals(paycheck.yearSchedule, 1, periods);
  const count = paycheck.yearSchedule
    .slice(0, periods)
    .filter((p) => !p.beforeStart && !p.afterEnd).length;
  return {
    ...paid,
    bonusNet: bonusNetIn(paid, paycheck.bonusEstimate),
    checks: count > 0 ? [{ salary, count }] : [],
  };
}

/** Several jobs' checks added up, line by line. */
export function sumPaid(jobs: readonly PaidChecks[]): PaidChecks {
  const total = (pick: (p: PaidChecks) => number) =>
    roundToCents(sumBy(jobs, pick));
  return {
    gross: total((p) => p.gross),
    preTax: total((p) => p.preTax),
    federal: total((p) => p.federal),
    ficaSS: total((p) => p.ficaSS),
    ficaMedicare: total((p) => p.ficaMedicare),
    fica: total((p) => p.fica),
    postTax: total((p) => p.postTax),
    net: total((p) => p.net),
    bonusGross: total((p) => p.bonusGross),
    bonusFederal: total((p) => p.bonusFederal),
    bonusFica: total((p) => p.bonusFica),
    bonusNet: total((p) => p.bonusNet),
    checks: jobs.flatMap((p) => p.checks),
  };
}

const projectedYears = (jobs: readonly JobPayYear[]) =>
  jobs.flatMap((j) => j.projected ?? []);

/** Projected: the year of the jobs held today. Year-end: every job's year, one that ended or
 *  starts later included. Year to date: what they have all paid so far. */
export const paidByView = (
  jobs: readonly JobPayYear[],
): Record<ViewMode, PaidChecks> => ({
  projected: sumPaid(projectedYears(jobs).map((y) => y.paid)),
  blended: sumPaid(jobs.map((j) => j.yearEnd.paid)),
  ytd: sumPaid(jobs.map((j) => j.soFar)),
});

/** The Projected year's earnings, which its income tax reads; null with no job held today. */
export function projectedEarnings(jobs: readonly JobPayYear[]) {
  const years = projectedYears(jobs);
  return years.length > 0
    ? sumHouseholdIncome(years.map((y) => y.earnings))
    : null;
}

/** Everyone's, or every job's, income added up. */
function sumIncome(incomes: readonly Income[]): Income {
  const total = (pick: (i: Income) => number) =>
    roundToCents(sumBy(incomes, pick));
  return {
    gross: total((i) => i.gross),
    net: total((i) => i.net),
    bonusGross: total((i) => i.bonusGross),
    bonusNet: total((i) => i.bonusNet),
  };
}

/** Pay and take-home in each view, over the jobs `paidByView` counts. */
export function incomeByView(
  jobs: readonly JobPayYear[],
): Record<ViewMode, Income> {
  const yearOf = ({ earnings: e }: JobYear): Income => ({
    gross: e.gross,
    net: e.netRegular + e.netBonus,
    bonusGross: e.bonus,
    bonusNet: e.netBonus,
  });
  const soFarOf = (p: PaidChecks): Income => ({
    gross: p.gross + p.bonusGross,
    net: p.net + p.bonusNet,
    bonusGross: p.bonusGross,
    bonusNet: p.bonusNet,
  });
  return {
    projected: sumIncome(projectedYears(jobs).map(yearOf)),
    blended: sumIncome(jobs.map((j) => yearOf(j.yearEnd))),
    ytd: sumIncome(jobs.map((j) => soFarOf(j.soFar))),
  };
}

/** The household's income in each view: its people's added up. */
export const householdIncomeByView = (
  people: readonly Record<ViewMode, Income>[],
): Record<ViewMode, Income> => ({
  projected: sumIncome(people.map((p) => p.projected)),
  blended: sumIncome(people.map((p) => p.blended)),
  ytd: sumIncome(people.map((p) => p.ytd)),
});
