/** Every Performance total, worked out from the accounts' year records: each category's year, the
 *  Retirement and Portfolio rollups, their returns and their lifetime totals. An open year and a
 *  closed one are added up alike. History rows hold what no account's record does. */
import {
  FULLY_RETIREMENT_PERF_CATEGORIES,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
} from "@/lib/config/display-labels";
import type { UnsplitYear } from "@/lib/config/display-labels/performance-tips";
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { AnnualCategory } from "./annual-rollups";
import { computeReturn } from "./returns";

const FIGURES = [
  "beginningBalance",
  "totalContributions",
  "yearlyGainLoss",
  "endingBalance",
  "employerContributions",
  "distributions",
  "fees",
  "rollovers",
] as const;

/** A year's eight figures. */
export type YearFigures = Record<(typeof FIGURES)[number], number>;
/** Lifetime totals through a year. */
export type LifetimeTotals = {
  lifetimeGains: number;
  lifetimeContributions: number;
  lifetimeMatch: number;
};

/** Which category an account counts in, and whether it is Retirement money. */
type Placement = { category: AnnualCategory; isRetirement: boolean };

/** One account's record of one year. */
export type AccountYear = YearFigures & Placement & { year: number };

/**
 * Money recorded for a category's year (or Portfolio's) that no account's record holds. Its
 * figures add to the accounts': all of the year when no account has a record in it. Its lifetime
 * figures are what the totals brought in at that year from before it, less anything they dropped.
 */
export type HistoryYear = YearFigures &
  LifetimeTotals & {
    year: number;
    category: AnnualCategory;
    /** A return recorded by hand. Null: worked out from the year's figures. */
    annualReturnPct: number | null;
  };

/** One category's year, or a rollup's. */
export type TotalsRow = YearFigures & {
  year: number;
  category: AnnualCategory;
  annualReturnPct: number | null;
  /** Null on a Retirement row: a history row brings in earlier money without saying whose it is. */
  lifetime: LifetimeTotals | null;
};

/** One figure added up to the cent. The + 0 keeps a sum that rounds to nothing from reading -0. */
const total = <P>(parts: readonly P[], figure: (part: P) => number) =>
  roundToCents(sumBy(parts, figure)) + 0;

const addFigures = (parts: readonly YearFigures[]): YearFigures => ({
  beginningBalance: total(parts, (p) => p.beginningBalance),
  totalContributions: total(parts, (p) => p.totalContributions),
  yearlyGainLoss: total(parts, (p) => p.yearlyGainLoss),
  endingBalance: total(parts, (p) => p.endingBalance),
  employerContributions: total(parts, (p) => p.employerContributions),
  distributions: total(parts, (p) => p.distributions),
  fees: total(parts, (p) => p.fees),
  rollovers: total(parts, (p) => p.rollovers),
});

const addLifetimes = (parts: readonly LifetimeTotals[]): LifetimeTotals => ({
  lifetimeGains: total(parts, (p) => p.lifetimeGains),
  lifetimeContributions: total(parts, (p) => p.lifetimeContributions),
  lifetimeMatch: total(parts, (p) => p.lifetimeMatch),
});

const lifetimeFlows = (f: YearFigures): LifetimeTotals => ({
  lifetimeGains: f.yearlyGainLoss,
  lifetimeContributions: f.totalContributions,
  lifetimeMatch: f.employerContributions,
});

const returnOf = (f: YearFigures) =>
  computeReturn(
    f.beginningBalance,
    f.totalContributions,
    f.yearlyGainLoss,
    f.distributions,
    f.fees,
    f.rollovers,
  );

const isZero = (f: YearFigures) => FIGURES.every((k) => f[k] === 0);

/** A year's Retirement money, or null when a history row's can't be told apart: its category holds
 *  accounts of both kinds. History that adds up to nothing over the year moved no money. */
function retirementFigures(
  records: readonly AccountYear[],
  history: readonly HistoryYear[],
  mixed: ReadonlySet<string>,
): YearFigures[] | null {
  const own = records.filter((r) => r.isRetirement);
  if (records.length > 0 && isZero(addFigures(history))) return own;
  const holding = history.filter((h) => !isZero(h));
  if (holding.some((h) => mixed.has(h.category))) return null;
  const retirement: readonly string[] = FULLY_RETIREMENT_PERF_CATEGORIES;
  return [...own, ...history.filter((h) => retirement.includes(h.category))];
}

/** The categories holding an account whose money isn't where the category's own usually is. */
function mixedCategories(placements: readonly Placement[]): Set<string> {
  const retirement: readonly string[] = FULLY_RETIREMENT_PERF_CATEGORIES;
  return new Set(
    placements
      .filter((p) => p.isRetirement !== retirement.includes(p.category))
      .map((p) => p.category),
  );
}

/**
 * The rows, by year: each category's, then Retirement's, then Portfolio's. `accounts` are the
 * tracked accounts, those with no record included. A year whose Retirement money can't be told
 * apart has no Retirement row and is listed in `unsplitYears`.
 */
export function performanceTotals(input: {
  records: readonly AccountYear[];
  history: readonly HistoryYear[];
  accounts: readonly Placement[];
}): { rows: TotalsRow[]; unsplitYears: UnsplitYear[] } {
  const { records, history } = input;
  const mixed = mixedCategories([...input.accounts, ...records]);
  const rows: TotalsRow[] = [];
  const unsplitYears: UnsplitYear[] = [];
  /** Each category's lifetime through its latest year so far: a closed account's stays. */
  const lifetimes = new Map<string, LifetimeTotals>();
  /** What only Portfolio's own history rows hold, through the year. */
  let portfolioOnly = addLifetimes([]);

  const years = new Set([...records, ...history].map((r) => r.year));
  for (const year of [...years].sort((a, b) => a - b)) {
    const recordsOfYear = records.filter((r) => r.year === year);
    const historyOfYear = history.filter((h) => h.year === year);
    const ofPortfolio = historyOfYear.find(
      (h) => h.category === PERF_CATEGORY_ALL,
    );
    const ofCategories = historyOfYear.filter((h) => h !== ofPortfolio);

    const names = new Set(
      [...recordsOfYear, ...ofCategories].map((r) => r.category),
    );
    const categoryRows = [...names].sort().map((category) => {
      const typed = ofCategories.find((h) => h.category === category);
      const figures = addFigures([
        ...recordsOfYear.filter((r) => r.category === category),
        ...(typed ? [typed] : []),
      ]);
      const before = lifetimes.get(category);
      const lifetime = addLifetimes([
        ...(before ? [before] : []),
        ...(typed ? [typed] : []),
        lifetimeFlows(figures),
      ]);
      lifetimes.set(category, lifetime);
      const annualReturnPct = typed?.annualReturnPct ?? returnOf(figures);
      return { year, category, ...figures, annualReturnPct, lifetime };
    });
    rows.push(...categoryRows);

    if (categoryRows.length > 0) {
      const parts = retirementFigures(recordsOfYear, ofCategories, mixed);
      if (parts === null)
        unsplitYears.push({
          year,
          reason: recordsOfYear.length === 0 ? "noAccounts" : "accountsDiffer",
        });
      else if (parts.length > 0) {
        const figures = addFigures(parts);
        rows.push({
          year,
          category: PERF_CATEGORY_RETIREMENT,
          ...figures,
          annualReturnPct: returnOf(figures),
          lifetime: null,
        });
      }
    }

    const figures = addFigures([
      ...categoryRows,
      ...(ofPortfolio ? [ofPortfolio] : []),
    ]);
    if (ofPortfolio)
      portfolioOnly = addLifetimes([
        portfolioOnly,
        ofPortfolio,
        lifetimeFlows(ofPortfolio),
      ]);
    // One category is the whole Portfolio, so its return is Portfolio's too.
    const only =
      categoryRows.length === 1 && !(ofPortfolio && !isZero(ofPortfolio))
        ? categoryRows[0]
        : undefined;
    rows.push({
      year,
      category: PERF_CATEGORY_ALL,
      ...figures,
      annualReturnPct:
        ofPortfolio?.annualReturnPct ??
        (only ? only.annualReturnPct : returnOf(figures)),
      lifetime: addLifetimes([...lifetimes.values(), portfolioOnly]),
    });
  }
  return { rows, unsplitYears };
}
