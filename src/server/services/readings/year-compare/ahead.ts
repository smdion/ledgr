/** The comparison's look ahead: what January 1 changes, this calendar year against the next,
 *  whichever two years are compared. */
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import {
  estimatedLimitsSay,
  startingBalancesSay,
  YEAR_COMPARE_AHEAD_TITLE,
} from "@/lib/config/display-labels/year-compare-ahead";
import { ACCOUNT_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import {
  limitRows,
  startingBalances,
} from "@/lib/pure/net-worth/year-compare-ahead";
import { isUnconfirmedCopy } from "@/lib/pure/tax/data-status";
import type { RequestScope } from "@/server/data/request-scope";
import { listContributionLimits } from "@/server/data/tax-tables";
import { readYearsIrsLimits } from "@/server/services/contributions/year-irs-limits";
import type { computePerformanceSummary } from "@/server/services/performance/summary";

type Summary = Awaited<ReturnType<typeof computePerformanceSummary>>;

/** This year's IRS limits and the next's; null when none are stored for any year. */
export async function loadAheadLimits(scope: RequestScope) {
  const rows = await scope.load(listContributionLimits);
  if (rows.length === 0) return null;
  const year = scope.asOf.getFullYear();
  const [thisYear, nextYear] = (
    await readYearsIrsLimits(scope, [year, year + 1])
  ).map((read) => ({
    ...read,
    copied: rows.some(
      (r) =>
        r.taxYear === read.storedYear &&
        ACCOUNT_LIMIT_KEYS.has(r.limitType) &&
        isUnconfirmedCopy(r),
    ),
  }));
  return { thisYear: thisYear!, nextYear: nextYear! };
}

/** Null when there are no limits to show. */
export function aheadSection(
  limits: Awaited<ReturnType<typeof loadAheadLimits>>,
  { annualRows }: Summary,
): CompareSection | null {
  if (!limits) return null;
  const { thisYear, nextYear } = limits;
  const starts = startingBalances(
    annualRows.filter((r) => r.category === PERF_CATEGORY_ALL),
    thisYear.year,
  );
  return {
    title: YEAR_COMPARE_AHEAD_TITLE,
    columns: { earlier: String(thisYear.year), later: String(nextYear.year) },
    rows: [...starts.rows, ...limitRows(thisYear.limits, nextYear.limits)],
    notes: [],
    about: [
      ...new Set([
        ...estimatedLimitsSay(thisYear),
        ...estimatedLimitsSay(nextYear),
        ...(starts.toClose === null
          ? []
          : [startingBalancesSay(starts.toClose)]),
      ]),
    ],
  };
}
