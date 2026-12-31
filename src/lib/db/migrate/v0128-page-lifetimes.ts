/** The lifetimes and rollup sums the Performance page worked out from the stored yearly totals: what
 *  the performance history converter keeps. */
import {
  isRollupCategory,
  PERF_CATEGORY_ALL,
} from "../../config/display-labels/performance";
import type { AnnualCategory } from "../../pure/investments/annual-rollups";
import type {
  LifetimeTotals,
  YearFigures,
} from "../../pure/investments/performance-totals";
import { computeReturn, sumAccounts } from "../../pure/investments/returns";
import { sumBy } from "../../utils/math";

/** A page row's figures and lifetimes. */
type PageFigures = YearFigures & LifetimeTotals;
type PageRow = PageFigures & { category: AnnualCategory; year: number };

const eachLifetime = (
  f: (key: keyof LifetimeTotals) => number,
): LifetimeTotals => ({
  lifetimeGains: f("lifetimeGains"),
  lifetimeContributions: f("lifetimeContributions"),
  lifetimeMatch: f("lifetimeMatch"),
});

/** Rows added into one, as accounts are, with their lifetimes. */
export const sumPageRows = (rows: readonly PageFigures[]) => ({
  ...sumAccounts(rows),
  ...eachLifetime((k) => sumBy(rows, (r) => r[k])),
});

/** A row's return: its stored one, else worked out from its flows. */
export const storedOrComputedReturn = (
  row: YearFigures & { annualReturnPct: number | null },
): number | null =>
  row.annualReturnPct ??
  computeReturn(
    row.beginningBalance,
    row.totalContributions,
    row.yearlyGainLoss,
    row.distributions,
    row.fees,
    row.rollovers,
  );

/** What a year's own flows add to its lifetime. */
const flowsOf = (r: PageRow): LifetimeTotals => ({
  lifetimeGains: r.yearlyGainLoss,
  lifetimeContributions: r.totalContributions,
  lifetimeMatch: r.employerContributions,
});

/** What a row carried in from before its year: its lifetime less its flows. */
const carriedIn = (r: PageRow): LifetimeTotals =>
  eachLifetime((k) => r[k] - flowsOf(r)[k]);

/** Each category's latest row among `rows`. */
function latestByCategory(rows: readonly PageRow[]): Map<string, PageRow> {
  const latest = new Map<string, PageRow>();
  for (const r of rows) {
    const seen = latest.get(r.category);
    if (!seen || r.year > seen.year) latest.set(r.category, r);
  }
  return latest;
}

/** Each account-type category's earliest row. */
function firstByCategory(rows: readonly PageRow[]): Map<string, PageRow> {
  const firsts = new Map<string, PageRow>();
  for (const r of rows) {
    const seen = firsts.get(r.category);
    if (!isRollupCategory(r.category) && (!seen || r.year < seen.year))
      firsts.set(r.category, r);
  }
  return firsts;
}

/** Money only Portfolio rows hold, from before any category row (every one when there is none): the
 *  latest such lifetime less what each category's first row carried in. Contributions and match
 *  can't be below 0. */
function beforeCategories(
  earlier: readonly PageRow[],
  thisYear: readonly PageRow[],
): LifetimeTotals {
  const firsts = firstByCategory(earlier);
  const first = Math.min(...[...firsts.values()].map((r) => r.year));
  const last = latestByCategory(earlier.filter((r) => r.year < first)).get(
    PERF_CATEGORY_ALL,
  );
  if (!last) return eachLifetime(() => 0);
  const openings = [
    ...firsts.values(),
    ...thisYear.filter((r) => !firsts.has(r.category)),
  ].map(carriedIn);
  return eachLifetime((k) => {
    const rest = last[k] - sumBy(openings, (o) => o[k]);
    return k === "lifetimeGains" ? rest : Math.max(0, rest);
  });
}

/** A Portfolio row's lifetimes: each category's latest, a closed one's last included, and
 *  `beforeCategories`. */
function portfolioLifetimes(
  yearRows: readonly PageRow[],
  earlier: readonly PageRow[],
): LifetimeTotals {
  const own = yearRows.filter((r) => !isRollupCategory(r.category));
  const isOwn = new Set(own.map((r) => r.category));
  const past = [...latestByCategory(earlier).values()].filter(
    (r) => !isRollupCategory(r.category) && !isOwn.has(r.category),
  );
  const lifetimes: LifetimeTotals[] = [
    ...own,
    ...past,
    beforeCategories(earlier, own),
  ];
  return eachLifetime((k) => sumBy(lifetimes, (l) => l[k]));
}

/** What each category's earliest row, as stored, carried in; Portfolio's too. */
export function pageOpenings(
  rows: readonly PageRow[],
): Map<string, LifetimeTotals> {
  const firsts = firstByCategory(rows);
  const [portfolio] = rows
    .filter((r) => r.category === PERF_CATEGORY_ALL)
    .sort((a, b) => a.year - b.year);
  if (portfolio) firsts.set(PERF_CATEGORY_ALL, portfolio);
  return new Map([...firsts].map(([c, r]) => [c, carriedIn(r)]));
}

/** The page's lifetimes. A finalized stored row keeps its own; an open row adds its flows to a
 *  running total from its category's opening. Then a Portfolio row in a year with category rows
 *  takes `portfolioLifetimes`. */
export function fillPageLifetimes(
  rows: (PageRow & { isFinalized: boolean })[],
  openings: ReadonlyMap<string, LifetimeTotals>,
  noStoredLifetime: ReadonlySet<PageRow>,
): void {
  const kept = (row: (typeof rows)[number]) =>
    row.isFinalized && !noStoredLifetime.has(row);
  for (const category of new Set(rows.map((r) => r.category))) {
    const ordered = rows
      .filter((r) => r.category === category)
      .sort((a, b) => a.year - b.year);
    let running =
      (!noStoredLifetime.has(ordered[0]!) && openings.get(category)) ||
      eachLifetime(() => 0);
    for (const row of ordered) {
      const before = running;
      running = kept(row)
        ? eachLifetime((k) => row[k])
        : eachLifetime((k) => before[k] + flowsOf(row)[k]);
      Object.assign(row, running);
    }
  }
  // One copy serves: the rule reads only categories and Portfolio rows before any category year,
  // and this pass rewrites neither.
  const shown = rows.map((r) => ({ ...r }));
  const categoryYears = new Set(
    shown.filter((r) => !isRollupCategory(r.category)).map((r) => r.year),
  );
  for (const row of rows)
    if (
      row.category === PERF_CATEGORY_ALL &&
      !kept(row) &&
      categoryYears.has(row.year)
    )
      Object.assign(
        row,
        portfolioLifetimes(
          shown.filter((r) => r.year === row.year),
          shown.filter((r) => r.year < row.year),
        ),
      );
}
