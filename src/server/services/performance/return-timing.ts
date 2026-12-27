/**
 * What each Performance row's return leaves unsaid about timing. The dates come only from
 * linked accounts' posted transactions, read once for every year and row.
 */
import type { Db } from "@/lib/db";
import type { Reads, RequestScope } from "@/server/data/request-scope";
import {
  loadClassifiedTransactions,
  loadFeedContext,
} from "@/server/data/investments";
import {
  inPerformanceCategory,
  type AnnualCategory,
} from "@/lib/pure/investments/annual-rollups";
import { categoryShift, datedShift } from "@/lib/pure/investments/dated-flows";
import { attributeFeeds } from "@/lib/pure/investments/flow-suggestions";
import {
  gainsBehind,
  type PerfCheck,
} from "@/lib/pure/investments/performance-checks";
import type { YearFlows } from "@/lib/pure/investments/return-capital";
import {
  returnPeriod,
  returnTiming,
  yearInProgress,
} from "@/lib/pure/investments/return-timing";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { parseLocalDateOnly } from "@/lib/utils/date";

type ReturnRow = YearFlows & {
  year: number;
  yearlyGainLoss: number;
  annualReturnPct: number | null;
};

/** The linked accounts, and their posted transactions by feed and year. */
async function loadDatedMoney(db: Db, reads: Reads) {
  const { feeds, subs } = await reads.load(loadFeedContext);
  const rows =
    feeds.length === 0 ? [] : await loadClassifiedTransactions(db, reads, {});
  const byFeedYear = Map.groupBy(
    rows,
    (r) => `${r.simplefinAccountId}|${r.posted.slice(0, 4)}`,
  );
  return {
    feeds,
    subs,
    of: (feedIds: readonly number[], year: number) =>
      feedIds.flatMap((id) => byFeedYear.get(`${id}|${year}`) ?? []),
  };
}

/** The page's rows with their timing lines. An account row also carries its
 *  `dated` money, which the custom filter adds up (addShifts), and the days
 *  that explain its gain's difference (`gainsBehind`). */
export async function withReturnTiming<
  A extends ReturnRow &
    Parameters<typeof inPerformanceCategory>[0] & {
      performanceAccountId: number | null;
      ownerPersonId: number | null;
      checks: readonly PerfCheck[];
    },
  C extends ReturnRow & { category: AnnualCategory; isFinalized: boolean },
>(
  db: Db,
  scope: RequestScope,
  page: {
    accountRows: readonly A[];
    annualRows: readonly C[];
    currentYear: number | null;
    performanceLastUpdated: string | null;
  },
) {
  const { currentYear, performanceLastUpdated } = page;
  const updatedOn =
    performanceLastUpdated === null
      ? null
      : calendarDateOf(parseLocalDateOnly(performanceLastUpdated));
  const closed = new Set(
    page.annualRows.filter((r) => r.isFinalized).map((r) => r.year),
  );
  const inProgress = (year: number) =>
    yearInProgress(year, { closed, currentYear, today: scope.today });
  const periodOf = (year: number) =>
    returnPeriod(year, inProgress(year), updatedOn);
  const money = await loadDatedMoney(db, scope);

  const rowsOnAccount = Map.groupBy(
    page.accountRows,
    (r) => `${r.performanceAccountId}|${r.year}`,
  );
  const feedRowsOf = (r: A) => {
    const { performanceAccountId, ownerPersonId, year } = r;
    if (performanceAccountId === null) return [];
    const { feedIds } = attributeFeeds(
      { performanceAccountId, ownerPersonId },
      rowsOnAccount.get(`${performanceAccountId}|${year}`)?.length ?? 1,
      money.feeds,
      money.subs,
    );
    return money.of(feedIds, year);
  };
  const accountRows = page.accountRows.map((r) => {
    const period = periodOf(r.year);
    const shift = period && datedShift(r, feedRowsOf(r), period);
    return {
      ...r,
      dated: { shift, period },
      timing: returnTiming(r, shift, period),
      gainsBehind: inProgress(r.year) ? gainsBehind(r.checks, updatedOn) : null,
    };
  });
  const annualRows = page.annualRows.map((r) => {
    const own = accountRows.filter(
      (a) => a.year === r.year && inPerformanceCategory(a, r.category),
    );
    return {
      ...r,
      timing: returnTiming(r, categoryShift(r, own), periodOf(r.year)),
    };
  });
  return { accountRows, annualRows };
}
