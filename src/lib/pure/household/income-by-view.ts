/** Pay and take-home in each of the header's views: the one split of a year's jobs by view. */
import type { computeAnnualEarnings } from "@/lib/pure/household/household-income";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import type { PaycheckResult } from "@/lib/pure/paycheck/paycheck.types";
import { bonusNetIn, yearTotals } from "@/lib/pure/paycheck/year-totals";
import { roundToCents, sumBy } from "@/lib/utils/math";

/** Cash pay and take-home, the bonus included and also on its own. */
export type Income = {
  gross: number;
  net: number;
  bonusGross: number;
  bonusNet: number;
};

/** One job's pay this year. */
export type JobPayYear = {
  /** Its whole year: its checks from its start to its last day or December 31. */
  earnings: ReturnType<typeof computeAnnualEarnings>;
  /** Its checks paid by today (incomeThrough). */
  soFar: Income;
  /** Held today: not ended, and started. */
  isCurrent: boolean;
};

/** What a job's first `periods` checks of the year paid, a bonus on one of them included. */
export function incomeThrough(
  paycheck: Pick<PaycheckResult, "yearSchedule" | "bonusEstimate">,
  periods: number,
): Income {
  const paid = yearTotals(paycheck.yearSchedule, 1, periods);
  const bonusNet = bonusNetIn(paid, paycheck.bonusEstimate);
  return {
    gross: roundToCents(paid.gross + paid.bonusGross),
    net: roundToCents(paid.net + bonusNet),
    bonusGross: paid.bonusGross,
    bonusNet,
  };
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

/** Projected: the year of the jobs held today. Year-end: every job's year, one that ended or
 *  starts later included. Year to date: what they have all paid so far. */
export function incomeByView(
  jobs: readonly JobPayYear[],
): Record<ViewMode, Income> {
  const yearOf = ({ earnings: e }: JobPayYear): Income => ({
    gross: e.gross,
    net: e.netRegular + e.netBonus,
    bonusGross: e.bonus,
    bonusNet: e.netBonus,
  });
  return {
    projected: sumIncome(jobs.filter((j) => j.isCurrent).map(yearOf)),
    blended: sumIncome(jobs.map(yearOf)),
    ytd: sumIncome(jobs.map((j) => j.soFar)),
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
