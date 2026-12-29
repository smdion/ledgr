/** A year's contribution rates: the money put into its accounts as a share of its pay. */
import type { StoredAccountType } from "@/lib/config/account-types.types";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_BROKERAGE,
  PERF_CATEGORY_DEFAULT,
} from "@/lib/config/display-labels/performance";
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { YearEndRow } from "./year-end-rows";

/** A year's contributions as a share of its pay over the same period: the current year's so far
 *  over its pay so far, a past year's over its gross income (`paySoFar` holds both). 0 with no
 *  contributions; null where the pay isn't known, or with contributions and no pay yet. */
export function contributionRate(
  row: { paySoFar: number | null },
  contributions: number | null | undefined,
): number | null {
  if (row.paySoFar === null) return null;
  if (!contributions) return 0;
  if (row.paySoFar <= 0) return null;
  return contributions / row.paySoFar;
}

/** One tracked account's money in so far this year, the employer's included. */
export type AccountSoFar = {
  accountType: StoredAccountType;
  money: number;
  /** The part of `money` that is the plan's, not recorded. */
  estimated: number;
};

/** `isEstimated`: some of the money counted is the plan's. */
export type ContributionRate = { rate: number | null; isEstimated: boolean };

/**
 * A year's rates: its 401(k) and IRA accounts, its brokerage accounts, and every account together.
 * The year in progress counts `soFar`, its money in through today; every other year its record.
 */
export function contributionRates(
  row: Pick<
    YearEndRow,
    "isCurrent" | "paySoFar" | "perfContributions" | "performanceByCategory"
  >,
  soFar: readonly AccountSoFar[],
): Record<"retirement" | "brokerage" | "portfolio", ContributionRate> {
  const rateOf = (
    recorded: number | null | undefined,
    accounts: readonly AccountSoFar[],
  ): ContributionRate =>
    row.isCurrent
      ? {
          rate: contributionRate(
            row,
            sumBy(accounts, (a) => a.money),
          ),
          isEstimated: roundToCents(sumBy(accounts, (a) => a.estimated)) !== 0,
        }
      : { rate: contributionRate(row, recorded), isEstimated: false };
  const inCategory = (category: string) =>
    rateOf(
      row.performanceByCategory[category]?.contributions,
      soFar.filter(
        (a) => accountTypeToPerformanceCategory(a.accountType) === category,
      ),
    );
  return {
    retirement: inCategory(PERF_CATEGORY_DEFAULT),
    brokerage: inCategory(PERF_CATEGORY_BROKERAGE),
    portfolio: rateOf(row.perfContributions, soFar),
  };
}
