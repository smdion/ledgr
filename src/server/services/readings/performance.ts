/**
 * The performance reading: each year's return, gain and flows for one Performance category, as
 * the Performance page's Annual Performance table shows them, and the lifetime totals its
 * summary cards show. Both come from the page's own summary.
 */
import type { Db } from "@/lib/db";
import {
  PERF_CATEGORY_ALL,
  type PerfCategory,
} from "@/lib/config/display-labels";
import { returnCapitalState } from "@/lib/pure/investments/return-capital";
import type { RequestScope } from "@/server/data/request-scope";
import { computePerformanceSummary } from "@/server/services/performance/summary";

/** The category's years, newest first, with what each year's capital says about its return;
 *  the lifetime totals and the categories the page has a tab for. */
export async function performanceReading(
  ctx: { db: Db; scope: RequestScope },
  input?: { category?: PerfCategory },
) {
  const summary = await computePerformanceSummary(ctx.db, ctx.scope);
  const category = input?.category ?? PERF_CATEGORY_ALL;
  const years = summary.annualRows
    .filter((r) => r.category === category)
    .sort((a, b) => b.year - a.year)
    .map((r) => ({
      year: r.year,
      beginningBalance: r.beginningBalance,
      /** Null when nobody typed into the year, as the page's dashes are. */
      flows: r.nothingTyped
        ? null
        : {
            totalContributions: r.totalContributions,
            employerContributions: r.employerContributions,
            distributions: r.distributions,
            rollovers: r.rollovers,
            fees: r.fees,
            yearlyGainLoss: r.yearlyGainLoss,
          },
      endingBalance: r.endingBalance,
      annualReturnPct: r.annualReturnPct,
      returnState: returnCapitalState(r),
      isFinalized: r.isFinalized,
      uncountedByAccounts: r.uncountedByAccounts,
    }));
  return {
    category,
    /** Years the Retirement rollup can't be split for (the Retirement tab's note). */
    retirementUnsplitYears: summary.retirementUnsplitYears,
    balanceMismatch: summary.balanceMismatch,
    categories: summary.categories,
    lastSnapshotDate: summary.lastSnapshotDate,
    lifetimeTotals: summary.lifetimeTotals,
    years,
    notes: summary.notes,
  };
}
