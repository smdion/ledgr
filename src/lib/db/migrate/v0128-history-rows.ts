/** Which history rows a household needs: the totals the Performance page shows from its stored rows,
 *  and the rows with which `performanceTotals` works out the same ones. */
import { isRetirementMoney } from "../../config/account-types";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
} from "../../config/display-labels/performance";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
} from "../../pure/investments/annual-rollups";
import { performanceAnnualRows } from "../../pure/investments/performance-annual-rows";
import {
  FIGURES,
  performanceTotals,
  type AccountYear,
  type HistoryYear,
  type LifetimeTotals,
  type TotalsRow,
  type YearFigures,
} from "../../pure/investments/performance-totals";
import { withRetirementRollup } from "../../pure/investments/retirement-rollup";
import { roundToCents } from "../../utils/math";
import { toNumber } from "../../utils/numbers";

export const LIFETIMES = [
  "lifetimeGains",
  "lifetimeContributions",
  "lifetimeMatch",
] as const satisfies readonly (keyof LifetimeTotals)[];

type Totals = Parameters<typeof performanceTotals>[0];
type StoredTotals = Parameters<typeof performanceAnnualRows>[0];
export type StoredRecords = Parameters<typeof performanceAnnualRows>[1];
type TrackedAccount =
  Parameters<typeof withRetirementRollup>[2] extends Map<number, infer A>
    ? A
    : never;

/** annual_return_pct holds six places, so a return this near is the same one. */
const SAME_RETURN = 5.1e-7;
const sameReturn = (a: number | null, b: number | null) =>
  a === b || (a !== null && b !== null && Math.abs(a - b) < SAME_RETURN);
/** The + 0 keeps no difference from reading -0. */
const minus = (a: number, b: number) => roundToCents(a - b) + 0;

const keyOf = (r: Pick<TotalsRow, "year" | "category">) =>
  `${r.year}|${r.category}`;
const byKey = (rows: readonly TotalsRow[]) =>
  new Map(rows.map((r) => [keyOf(r), r]));

const figuresOf = (r: Record<keyof YearFigures, string | number | null>) => ({
  beginningBalance: toNumber(r.beginningBalance),
  totalContributions: toNumber(r.totalContributions),
  yearlyGainLoss: toNumber(r.yearlyGainLoss),
  endingBalance: toNumber(r.endingBalance),
  employerContributions: toNumber(r.employerContributions),
  distributions: toNumber(r.distributions),
  fees: toNumber(r.fees),
  rollovers: toNumber(r.rollovers),
});

/** What Performance shows from the stored rows, and what `performanceTotals` reads. */
export function shownTotals(
  annual: StoredTotals,
  stored: StoredRecords,
  masters: TrackedAccount[],
) {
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
  return { shown, unsplitYears: page.unsplitYears, records, accounts };
}

/** Whether the row says anything: a figure, a lifetime amount or a return that isn't 0. */
const holdsAnything = (row: TotalsRow) =>
  FIGURES.some((f) => row[f] !== 0) ||
  LIFETIMES.some((f) => row.lifetime !== null && row.lifetime[f] !== 0) ||
  (row.annualReturnPct !== null && row.annualReturnPct !== 0);

/** Whether an account's record counts in the row. */
function countsIn(record: AccountYear, row: TotalsRow): boolean {
  if (record.year !== row.year) return false;
  if (row.category === PERF_CATEGORY_RETIREMENT) return record.isRetirement;
  return row.category === PERF_CATEGORY_ALL || record.category === row.category;
}

/** The rows less those of nothing but zeros with no account's record behind them: an account that
 *  changed type leaves one in its old category, and in Retirement. */
export const withoutEmpty = (
  rows: readonly TotalsRow[],
  records: readonly AccountYear[],
) =>
  rows.filter(
    (row) => holdsAnything(row) || records.some((r) => countsIn(r, row)),
  );

/** One category's year solved: what the worked-out row lacks of `row`, or null when it lacks nothing. */
function solve(
  row: TotalsRow,
  lifetime: LifetimeTotals,
  { records, accounts, history }: Totals,
): HistoryYear | null {
  const workedWith = (rows: readonly HistoryYear[]) =>
    byKey(performanceTotals({ records, history: rows, accounts }).rows).get(
      keyOf(row),
    );
  const worked = workedWith(history);
  const lacking = (f: keyof YearFigures) => minus(row[f], worked?.[f] ?? 0);
  const blank: HistoryYear = {
    year: row.year,
    category: row.category,
    beginningBalance: lacking("beginningBalance"),
    totalContributions: lacking("totalContributions"),
    yearlyGainLoss: lacking("yearlyGainLoss"),
    endingBalance: lacking("endingBalance"),
    employerContributions: lacking("employerContributions"),
    distributions: lacking("distributions"),
    fees: lacking("fees"),
    rollovers: lacking("rollovers"),
    lifetimeGains: 0,
    lifetimeContributions: 0,
    lifetimeMatch: 0,
    annualReturnPct: null,
  };
  // With the year's figures right, what is left is the return and the lifetime.
  const then = workedWith([...history, blank]);
  const brought = (f: keyof LifetimeTotals) =>
    minus(lifetime[f], then?.lifetime?.[f] ?? 0);
  const solved: HistoryYear = {
    ...blank,
    lifetimeGains: brought("lifetimeGains"),
    lifetimeContributions: brought("lifetimeContributions"),
    lifetimeMatch: brought("lifetimeMatch"),
    annualReturnPct: sameReturn(
      row.annualReturnPct,
      then?.annualReturnPct ?? null,
    )
      ? null
      : row.annualReturnPct,
  };
  const holdsNothing =
    solved.annualReturnPct === null &&
    [...FIGURES, ...LIFETIMES].every((f) => solved[f] === 0);
  return worked && holdsNothing ? null : solved;
}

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
  const ordered = [...shown].sort(
    (a, b) =>
      a.year - b.year || Number(isPortfolio(a)) - Number(isPortfolio(b)),
  );
  for (const row of ordered) {
    // Retirement is a rollup of the others, with no history of its own.
    if (row.lifetime === null) continue;
    const solved = solve(row, row.lifetime, { records, accounts, history });
    if (solved) history.push(solved);
  }
  return history;
}

/** One figure of one row that two sides give differently. */
type Difference = Pick<TotalsRow, "year" | "category"> & {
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
    const one = x ?? y;
    if (!one) return [];
    const { year, category } = one;
    const ending = (row: TotalsRow | undefined) => row?.endingBalance ?? null;
    if (!x || !y)
      return [
        { year, category, figure: "row", from: ending(x), to: ending(y) },
      ];
    const out: Difference[] = [];
    for (const figure of FIGURES)
      if (minus(x[figure], y[figure]) !== 0)
        out.push({ year, category, figure, from: x[figure], to: y[figure] });
    for (const figure of LIFETIMES) {
      const p = x.lifetime ? x.lifetime[figure] : null;
      const q = y.lifetime ? y.lifetime[figure] : null;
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
