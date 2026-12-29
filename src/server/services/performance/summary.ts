import type { Db } from "@/lib/db";
import { loadStoredStamp } from "@/lib/db/stored-setting";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { listTrackedAccounts } from "@/server/data/account-names";
import type { RequestScope } from "@/server/data/request-scope";
import { getAllPeople } from "@/server/data/people";
import {
  getAccountPerformance,
  getAnnualPerformance,
  listAccountBasis,
} from "@/server/data/performance-rows";
import { accountNameFields } from "@/lib/utils/account-name";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { buildPerfAccountLookups } from "@/lib/pure/investments/annual-rollups";
import { readablePerformanceRows } from "@/lib/pure/investments/gone-rows";
import { loadPerformanceChecks } from "@/server/services/performance/performance-checks";
import { withGainsBehind } from "@/lib/pure/investments/performance-checks";
import { withRetirementRollup } from "@/lib/pure/investments/retirement-rollup";
import { flagUncountedRows } from "@/lib/pure/investments/uncounted-rows";
import {
  currentRecordYear,
  firstBalanceOf,
  untypedYears,
} from "@/lib/pure/investments/year-records";
import { loadYearStarts } from "@/server/services/net-worth/year-end-snapshots";
import { calendarYear } from "@/lib/utils/date";
import {
  performanceAnnualRows,
  performanceCategories,
  performanceLifetimeFlows,
} from "@/lib/pure/investments/performance-annual-rows";
import {
  performanceAccountRows,
  performanceBalanceMismatch,
} from "@/lib/pure/investments/performance-account-rows";

export async function computePerformanceSummary(db: Db, reads: RequestScope) {
  const [annual, stored, perfAccounts, people, basisRows] = await Promise.all([
    getAnnualPerformance(db),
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
    annual,
    accounts,
    calendarYear(reads.today),
  );
  const { annualRows: categoryRows } = performanceAnnualRows(
    annual,
    accounts,
    perfLookups,
    currentYear,
  );

  const { annualRows: shownRows, unsplitYears } = withRetirementRollup(
    categoryRows,
    accounts,
    perfLookups,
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
  const portfolioRows = categoryRows
    .filter((r) => r.category === PERF_CATEGORY_ALL)
    .sort((a, b) => b.year - a.year);
  const latestPortfolio = portfolioRows[0] ?? null;
  // They add up the years typed into; with none, they are missing.
  const lifetime = (total: number) =>
    annualRows.every((r) => r.nothingTyped) ? null : total;

  const snapshotData = await getLatestSnapshot(db);
  const currentPortfolioValue = snapshotData?.total ?? null;
  const lastSnapshotDate = snapshotData?.snapshot.snapshotDate ?? null;

  // Null until a performance write stamps it
  const performanceLastUpdated =
    (await loadStoredStamp(db, "performance_last_updated")) ?? null;
  const page = { accountRows, annualRows, currentYear, performanceLastUpdated };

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
    performanceLifetimeFlows(categoryRows);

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
    lifetimeTotals: latestPortfolio
      ? {
          gains: lifetime(latestPortfolio.lifetimeGains),
          contributions: lifetime(latestPortfolio.lifetimeContributions),
          match: lifetime(latestPortfolio.lifetimeMatch),
          fees: lifetime(lifetimeFees),
          distributions: lifetime(lifetimeDistributions),
          endingBalance: currentPortfolioValue ?? latestPortfolio.endingBalance,
        }
      : null,
  };
}
