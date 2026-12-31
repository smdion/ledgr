/**
 * Compares a household's Performance totals three ways: as its tables store them, as the
 * Performance page shows them today, and as performanceTotals works them out from the accounts'
 * records and the history rows the converter wrote.
 */
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { differences, withoutEmpty } from "@/lib/db/migrate/v0128-history-rows";
import {
  FIGURES,
  performanceTotals,
  type AccountYear,
  type HistoryYear,
  type TotalsRow,
  type YearFigures,
} from "@/lib/pure/investments/performance-totals";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
} from "@/lib/pure/investments/annual-rollups";
import { performanceAnnualRows } from "@/lib/pure/investments/performance-annual-rows";
import { withRetirementRollup } from "@/lib/pure/investments/retirement-rollup";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
} from "@/lib/config/display-labels";
import { isRetirementMoney } from "@/lib/config/account-types";
import { roundToCents } from "@/lib/utils/math";
import {
  getAccountPerformance,
  getAnnualPerformance,
} from "@/server/data/performance-rows";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import {
  lastSnapshotPerYear,
  loadYearEndSnapshots,
} from "@/server/services/net-worth/year-end-snapshots";
import { portfolioByTaxLocationFrom } from "@/lib/pure/net-worth/tax-location";
import { buildYearEndHistory } from "@/server/services/net-worth/year-end-history";

const figuresOf = (r: Record<keyof YearFigures, string | number>) =>
  Object.fromEntries(FIGURES.map((f) => [f, Number(r[f])])) as YearFigures;

/** A household's totals as stored, shown and worked out, with the other copies beside them. */
export async function comparePerformance(db: Db, asOf: Date) {
  const annual = await getAnnualPerformance(db);
  const stored = await getAccountPerformance(db);
  const masters = await listPerformanceAccounts(db);
  const lookups = buildPerfAccountLookups(masters);

  const { annualRows } = performanceAnnualRows(annual, stored, lookups, null);
  const page = withRetirementRollup(annualRows, stored, lookups, null);
  const shown = page.annualRows.map((r): TotalsRow => {
    const { lifetimeGains, lifetimeContributions, lifetimeMatch } = r;
    return {
      year: r.year,
      category: r.category,
      ...figuresOf(r),
      annualReturnPct: r.annualReturnPct,
      lifetime:
        lifetimeGains === null
          ? null
          : { lifetimeGains, lifetimeContributions, lifetimeMatch },
    };
  });
  const lifetimeOf = (
    r: Record<
      "lifetimeGains" | "lifetimeContributions" | "lifetimeMatch",
      string
    >,
  ) => ({
    lifetimeGains: Number(r.lifetimeGains),
    lifetimeContributions: Number(r.lifetimeContributions),
    lifetimeMatch: Number(r.lifetimeMatch),
  });
  const returnOf = (r: { annualReturnPct: string | null }) =>
    r.annualReturnPct === null ? null : Number(r.annualReturnPct);
  const storedRows = annual.map((r): TotalsRow => ({
    year: r.year,
    category: r.category,
    ...figuresOf(r),
    annualReturnPct: returnOf(r),
    lifetime: lifetimeOf(r),
  }));

  const records = stored.map((r): AccountYear => ({
    year: r.year,
    category: getEffectiveCategory(r, lookups),
    isRetirement: isRetirementMoney(r.parentCategory),
    ...figuresOf(r),
  }));
  const accounts = masters.map((m) => ({
    category: accountTypeToPerformanceCategory(m.accountType),
    isRetirement: isRetirementMoney(m.parentCategory),
  }));
  const history = (
    await db
      .select()
      .from(schema.performanceHistory)
      .orderBy(schema.performanceHistory.id)
  ).map((r): HistoryYear => ({
    year: r.year,
    category: r.category,
    ...figuresOf(r),
    ...lifetimeOf(r),
    annualReturnPct: returnOf(r),
  }));
  const alone = performanceTotals({ records, history: [], accounts });
  const worked = performanceTotals({ records, history, accounts });
  const kept = withoutEmpty(shown, records);

  return {
    stored: storedRows,
    /** The page's rows, less the empty ones the converter leaves out. */
    shown: kept,
    emptied: shown.filter((r) => !kept.includes(r)),
    records,
    history,
    /** From the accounts' records alone. */
    alone: alone.rows,
    /** With the history rows. */
    worked: worked.rows,
    differences: differences(kept, worked.rows),
    unsplit: { shown: page.unsplitYears, worked: worked.unsplitYears },
    others: await otherCopies(db, asOf, worked.rows, records),
  };
}

/** The copies outside annual_performance: each year's closed flags, the Net Worth history's balance
 *  and Performance figures, the split by tax type, and each account's ending. */
async function otherCopies(
  db: Db,
  asOf: Date,
  worked: readonly TotalsRow[],
  records: readonly AccountYear[],
) {
  const annual = await getAnnualPerformance(db);
  const stored = await getAccountPerformance(db);
  const netWorth = await db.select().from(schema.netWorthAnnual);
  const closes = await db.select().from(schema.yearCloseRecords);
  const basis = await db.select().from(schema.accountBasis);
  const lastSnapshots = await lastSnapshotPerYear(db);
  const history = await buildYearEndHistory(db, asOf);

  const yearOf = (r: { yearEndDate: string }) =>
    Number(r.yearEndDate.slice(0, 4));
  const years = [
    ...new Set([
      ...annual.map((r) => r.year),
      ...stored.map((r) => r.year),
      ...netWorth.map(yearOf),
    ]),
  ].sort((a, b) => a - b);
  const every = (rows: { isFinalized: boolean }[]) =>
    rows.length === 0
      ? "-"
      : rows.every((r) => r.isFinalized)
        ? "closed"
        : rows.some((r) => r.isFinalized)
          ? "mixed"
          : "open";
  const flags = years.map((year) => ({
    year,
    totals: every(annual.filter((r) => r.year === year)),
    accounts: every(stored.filter((r) => r.year === year)),
    basis: every(basis.filter((r) => r.year === year)),
    netWorthRow: netWorth.some((r) => yearOf(r) === year),
    closeRecord: closes.some((r) => r.year === year),
  }));

  const balances = history
    .filter((r) => !r.isCurrent)
    .map((r) => {
      const own = records.filter((a) => a.year === r.year);
      const portfolio = worked.find(
        (w) => w.year === r.year && w.category === PERF_CATEGORY_ALL,
      );
      return {
        year: r.year,
        /** Historical's investments. */
        historical: r.portfolioTotal,
        storedCopy: Number(
          netWorth.find((n) => yearOf(n) === r.year)!.portfolioTotal,
        ),
        accounts:
          own.length > 0
            ? roundToCents(own.reduce((s, a) => s + a.endingBalance, 0))
            : null,
        historicalPerformance: r.perfEndingBalance,
        performance: portfolio?.endingBalance ?? null,
        historicalCategories: Object.keys(r.performanceByCategory).sort(),
        categories: worked
          .filter((w) => w.year === r.year && w.lifetime !== null)
          .map((w) => w.category)
          .filter((c) => c !== PERF_CATEGORY_ALL),
      };
    });

  const splits = [];
  for (const row of netWorth) {
    const snapshot = lastSnapshots.get(yearOf(row));
    splits.push({
      year: yearOf(row),
      stored: row.portfolioByTaxLocation,
      snapshot: snapshot
        ? portfolioByTaxLocationFrom(await getSnapshotRows(db, snapshot.id))
        : null,
    });
  }

  const endings = (await loadYearEndSnapshots(db)).flatMap((s) =>
    [...s.byAccount].flatMap(([id, balance]) => {
      const own = stored.filter(
        (r) => r.year === s.year && r.performanceAccountId === id,
      );
      const ending = roundToCents(
        own.reduce((sum, r) => sum + Number(r.endingBalance), 0),
      );
      return own.length > 0 && ending !== roundToCents(balance)
        ? [{ year: s.year, account: id, ending, snapshot: balance }]
        : [];
    }),
  );
  return { flags, balances, splits, endings };
}
