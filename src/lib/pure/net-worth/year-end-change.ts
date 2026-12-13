import { roundToCents } from "@/lib/utils/math";

/** How a year's net worth moved: from the year before it in the history (the
 *  Trends page's Year-over-Year History), and from it to the latest year. */
export type NetWorthChange = {
  /** Dollars since the year before; null for the first year. */
  change: number | null;
  /** That change as a fraction of the year before's net worth; null for the
   *  first year or when that net worth is 0. */
  changePercent: number | null;
  /** Dollars from this year to the latest one; 0 for the latest year. */
  changeToLatest: number;
};

/** Net worth's change from one year-end reading to a later chosen one, to the
 *  cent, with its percent of the earlier one (null when that is 0). */
export function netWorthChangeBetween(
  from: number,
  to: number,
): { change: number; changePercent: number | null } {
  const change = roundToCents(to - from);
  return {
    change,
    changePercent: from !== 0 ? change / Math.abs(from) : null,
  };
}

/** Each year with its net worth changes, in the history's order. A change is
 *  worked out once here, so every page and the chat state the same one. */
export function withNetWorthChanges<
  T extends { year: number; netWorth: number },
>(years: readonly T[]): (T & NetWorthChange)[] {
  const byYear = [...years].sort((a, b) => a.year - b.year);
  if (byYear.length === 0) return [];
  const latestNetWorth = byYear[byYear.length - 1]!.netWorth;
  const before = new Map(byYear.map((y, i) => [y.year, byYear[i - 1]]));
  return years.map((y) => {
    const prev = before.get(y.year);
    const step = prev ? netWorthChangeBetween(prev.netWorth, y.netWorth) : null;
    return {
      ...y,
      change: step?.change ?? null,
      changePercent: step?.changePercent ?? null,
      changeToLatest: roundToCents(latestNetWorth - y.netWorth),
    };
  });
}
