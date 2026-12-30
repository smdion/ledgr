/**
 * Compares a household's Performance totals three ways: as its tables store them, as the
 * Performance page shows them today, and as performanceTotals works them out. `historyFor` gives
 * the history rows that make the worked-out rows equal the shown ones.
 */
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import {
  performanceTotals,
  type AccountYear,
  type HistoryYear,
  type LifetimeTotals,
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

export const FIGURES = [
  "beginningBalance",
  "totalContributions",
  "yearlyGainLoss",
  "endingBalance",
  "employerContributions",
  "distributions",
  "fees",
  "rollovers",
] as const satisfies readonly (keyof YearFigures)[];
export const LIFETIMES = [
  "lifetimeGains",
  "lifetimeContributions",
  "lifetimeMatch",
] as const satisfies readonly (keyof LifetimeTotals)[];

/** annual_return_pct holds six places, so a return this near is the same one. */
const SAME_RETURN = 5.1e-7;
const sameReturn = (a: number | null, b: number | null) =>
  a === b || (a !== null && b !== null && Math.abs(a - b) < SAME_RETURN);
const minus = (a: number, b: number) => roundToCents(a - b) + 0;

const byKey = (rows: readonly TotalsRow[]) =>
  new Map(rows.map((r) => [`${r.year}|${r.category}`, r]));

type Totals = Parameters<typeof performanceTotals>[0];

/**
 * The history rows with which the worked-out totals equal `shown`: each category's year first, in
 * year order, then Portfolio's, each solved with the ones before it in place.
 */
export function historyFor(
  shown: readonly TotalsRow[],
  { records, accounts }: Pick<Totals, "records" | "accounts">,
): HistoryYear[] {
  const history: HistoryYear[] = [];
  const isPortfolio = (r: TotalsRow) => r.category === PERF_CATEGORY_ALL;
  const ordered = shown
    .filter((r) => r.lifetime !== null)
    .sort(
      (a, b) =>
        a.year - b.year || Number(isPortfolio(a)) - Number(isPortfolio(b)),
    );
  for (const row of ordered) {
    const worked = byKey(
      performanceTotals({ records, history, accounts }).rows,
    ).get(`${row.year}|${row.category}`);
    const difference = Object.fromEntries(
      FIGURES.map((f) => [f, minus(row[f], worked?.[f] ?? 0)]),
    ) as YearFigures;
    const blank = {
      year: row.year,
      category: row.category,
      ...difference,
      lifetimeGains: 0,
      lifetimeContributions: 0,
      lifetimeMatch: 0,
      annualReturnPct: null,
    };
    // With the year's figures right, what is left is the return and the lifetime.
    const then = byKey(
      performanceTotals({ records, history: [...history, blank], accounts })
        .rows,
    ).get(`${row.year}|${row.category}`)!;
    const solved: HistoryYear = {
      ...blank,
      lifetimeGains: minus(
        row.lifetime!.lifetimeGains,
        then.lifetime!.lifetimeGains,
      ),
      lifetimeContributions: minus(
        row.lifetime!.lifetimeContributions,
        then.lifetime!.lifetimeContributions,
      ),
      lifetimeMatch: minus(
        row.lifetime!.lifetimeMatch,
        then.lifetime!.lifetimeMatch,
      ),
      annualReturnPct: sameReturn(row.annualReturnPct, then.annualReturnPct)
        ? null
        : row.annualReturnPct,
    };
    const holdsNothing =
      solved.annualReturnPct === null &&
      [...FIGURES, ...LIFETIMES].every((f) => solved[f] === 0);
    if (!worked || !holdsNothing) history.push(solved);
  }
  return history;
}

/** One figure of one row that two sides give differently. */
export type Difference = {
  year: number;
  category: string;
  figure: string;
  from: number | null;
  to: number | null;
};

/** Every figure of `from`'s rows that `to` gives differently, and rows only one side has. */
export function differences(
  from: readonly TotalsRow[],
  to: readonly TotalsRow[],
): Difference[] {
  const [a, b] = [byKey(from), byKey(to)];
  return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap((key) => {
    const [x, y] = [a.get(key), b.get(key)];
    const { year, category } = (x ?? y)!;
    if (!x || !y)
      return [
        {
          year,
          category,
          figure: "row",
          from: x ? x.endingBalance : null,
          to: y ? y.endingBalance : null,
        },
      ];
    const out: Difference[] = [];
    for (const figure of FIGURES)
      if (minus(x[figure], y[figure]) !== 0)
        out.push({ year, category, figure, from: x[figure], to: y[figure] });
    for (const figure of LIFETIMES) {
      const [p, q] = [
        x.lifetime?.[figure] ?? null,
        y.lifetime?.[figure] ?? null,
      ];
      if (p === null ? q !== null : q === null || minus(p, q) !== 0)
        out.push({ year, category, figure, from: p, to: q });
    }
    if (!sameReturn(x.annualReturnPct, y.annualReturnPct))
      out.push({
        year,
        category,
        figure: "annualReturnPct",
        from: x.annualReturnPct,
        to: y.annualReturnPct,
      });
    return out;
  });
}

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
  const storedRows = annual.map((r): TotalsRow => ({
    year: r.year,
    category: r.category,
    ...figuresOf(r),
    annualReturnPct:
      r.annualReturnPct === null ? null : Number(r.annualReturnPct),
    lifetime: {
      lifetimeGains: Number(r.lifetimeGains),
      lifetimeContributions: Number(r.lifetimeContributions),
      lifetimeMatch: Number(r.lifetimeMatch),
    },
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
  const history = historyFor(shown, { records, accounts });
  const alone = performanceTotals({ records, history: [], accounts });
  const worked = performanceTotals({ records, history, accounts });

  return {
    stored: storedRows,
    shown,
    records,
    history,
    /** From the accounts' records alone. */
    alone: alone.rows,
    /** With the history rows. */
    worked: worked.rows,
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
  const portfolio = byKey(worked);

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
        performance:
          portfolio.get(`${r.year}|${PERF_CATEGORY_ALL}`)?.endingBalance ??
          null,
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
