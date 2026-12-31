import type { Db } from "@/lib/db";
import { loadStoredStamp } from "@/lib/db/stored-setting";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { listTrackedAccounts } from "@/server/data/account-names";
import type { RequestScope } from "@/server/data/request-scope";
import { getAllPeople } from "@/server/data/people";
import {
  getAccountPerformance,
  listAccountBasis,
  listClosedYears,
  listPerformanceHistory,
} from "@/server/data/performance-rows";
import { accountNameFields } from "@/lib/utils/account-name";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { buildPerfAccountLookups } from "@/lib/pure/investments/annual-rollups";
import { readablePerformanceRows } from "@/lib/pure/investments/gone-rows";
import { loadPerformanceChecks } from "@/server/services/performance/performance-checks";
import { withGainsBehind } from "@/lib/pure/investments/performance-checks";
import { performanceTotals } from "@/lib/pure/investments/performance-totals";
import { totalsInput } from "@/lib/pure/investments/performance-totals-input";
import { flagUncountedRows } from "@/lib/pure/investments/uncounted-rows";
import {
  currentRecordYear,
  firstBalanceOf,
  untypedYears,
} from "@/lib/pure/investments/year-records";
import { loadYearStarts } from "@/server/services/net-worth/year-end-snapshots";
import { calendarYear } from "@/lib/utils/date";
import {
  performanceCategories,
  performanceLifetimeFlows,
  performancePageRows,
} from "@/lib/pure/investments/performance-page-rows";
import {
  performanceAccountRows,
  performanceBalanceMismatch,
} from "@/lib/pure/investments/performance-account-rows";

export async function computePerformanceSummary(db: Db, reads: RequestScope) {
  const [closedYears, history, stored, perfAccounts, people, basisRows] =
    await Promise.all([
      listClosedYears(db),
      listPerformanceHistory(db),
      getAccountPerformance(db),
      listTrackedAccounts(reads),
      reads.load(getAllPeople),
      listAccountBasis(db),
    ]);
  const peopleMap = new Map(people.map((p) => [p.id, p.name]));
  const { accounts, notes } = readablePerformanceRows(
    stored,
    perfAccounts,
    basisRows,
    peopleMap,
  );
  const perfLookups = buildPerfAccountLookups(perfAccounts);
  // Exact (account, owner, year) match: each year shows its own; no row = blank.
  const basisByKey = new Map(
    basisRows.map((b) => [
      `${b.performanceAccountId}|${b.ownerPersonId}|${b.year}`,
      b,
    ]),
  );

  const currentYear = currentRecordYear(
    closedYears,
    accounts,
    calendarYear(reads.today),
  );
  const input = totalsInput(accounts, history, perfAccounts);
  const { rows: totals, unsplitYears } = performanceTotals(input);
  const shownRows = performancePageRows(
    totals,
    { records: input.records, history, closedYears },
    currentYear,
  );
  // A category row can hold money no account row counts, so both say whether a year is typed into.
  const untyped = untypedYears([
    ...accounts,
    ...shownRows.map((r) => ({ ...r, note: null })),
  ]);
  /** A row's return, missing in a year nobody typed into; its $0 flows are missing there too. */
  const returnOf = (r: { year: number; annualReturnPct: number | null }) =>
    untyped.has(r.year) ? null : r.annualReturnPct;
  const annualRows = shownRows.map((r) => ({
    ...r,
    annualReturnPct: returnOf(r),
    nothingTyped: untyped.has(r.year),
  }));

  // Categories in annualRows, the Retirement rollup rows included
  const { categories, accountTypeCategories, parentCategories } =
    performanceCategories(annualRows);

  // Reconciliation checks (one path: also what "accept this gap" reads).
  const checksByRow = await loadPerformanceChecks(db, accounts);

  // For the current year only: Update Performance asks about it there.
  const starts =
    currentYear === null ? null : await loadYearStarts(db, currentYear);
  const firstBalances = new Map(
    accounts.map((r) => [
      r.id,
      starts && r.year === currentYear
        ? firstBalanceOf(r, accounts, starts)
        : null,
    ]),
  );
  const accountRows = performanceAccountRows(
    accounts,
    perfLookups,
    basisRows,
    basisByKey,
    peopleMap,
    checksByRow,
  ).accountRows.map((r) => ({
    ...r,
    annualReturnPct: returnOf(r),
    firstBalance: firstBalances.get(r.id)!,
  }));

  // Lifetime totals: the most recent Portfolio row's
  const latestPortfolio = totals.findLast(
    (r) => r.category === PERF_CATEGORY_ALL,
  );
  // They add up the years typed into; with none, they are missing.
  const lifetime = (total: number) =>
    annualRows.every((r) => r.nothingTyped) ? null : total;

  const snapshotData = await getLatestSnapshot(db);
  const currentPortfolioValue = snapshotData?.total ?? null;
  const lastSnapshotDate = snapshotData?.snapshot.snapshotDate ?? null;

  // Null until a performance write stamps it
  const performanceLastUpdated =
    (await loadStoredStamp(db, "performance_last_updated")) ?? null;
  const page = {
    accountRows,
    closedYears,
    currentYear,
    performanceLastUpdated,
  };

  const masterAccounts = perfAccounts.map((pa) => ({
    id: pa.id,
    institution: pa.institution,
    ...accountNameFields(pa),
    ownerPersonId: pa.ownerPersonId,
    partsOwner: pa.partsOwner,
    parentCategory: pa.parentCategory,
    accountType: pa.accountType,
    isActive: pa.isActive,
    displayOrder: pa.displayOrder,
    costBasis: String(pa.costBasis),
  }));

  const { lifetimeFees, lifetimeDistributions } =
    performanceLifetimeFlows(totals);

  // Only when both share a date: a different date means expected staleness.
  const { balanceMismatch } = performanceBalanceMismatch(
    snapshotData,
    performanceLastUpdated,
    accountRows,
    currentYear,
  );

  return {
    categories,
    accountTypeCategories,
    parentCategories,
    currentYear,
    annualRows: flagUncountedRows(annualRows, accounts, perfLookups),
    accountRows: withGainsBehind(page, reads.today),
    retirementUnsplitYears: unsplitYears,
    masterAccounts,
    lastSnapshotDate,
    performanceLastUpdated,
    balanceMismatch,
    notes,
    lifetimeTotals: latestPortfolio?.lifetime
      ? {
          gains: lifetime(latestPortfolio.lifetime.lifetimeGains),
          contributions: lifetime(
            latestPortfolio.lifetime.lifetimeContributions,
          ),
          match: lifetime(latestPortfolio.lifetime.lifetimeMatch),
          fees: lifetime(lifetimeFees),
          distributions: lifetime(lifetimeDistributions),
          endingBalance: currentPortfolioValue ?? latestPortfolio.endingBalance,
        }
      : null,
  };
}
