/** Which stored balances a date reads: a year-end row's, or today's. */
import { calendarYear } from "@/lib/utils/date";

/** Where a date's balances come from. */
export type BalanceSource<T> =
  { from: "today" } | { from: "yearEnd"; year: number; row: T };

/** The balances recorded once a year, at `date`: today's from `today` on, else
 *  the last year-end's on or before it; null when none is recorded by then.
 *  Days are "YYYY-MM-DD". */
export function balancesAsOf<T extends { yearEndDate: string }>(
  yearEnds: readonly T[],
  date: string,
  today: string,
): BalanceSource<T> | null {
  if (date >= today) return { from: "today" };
  let last: T | undefined;
  for (const row of yearEnds)
    if (
      row.yearEndDate <= date &&
      (!last || row.yearEndDate > last.yearEndDate)
    )
      last = row;
  return last
    ? { from: "yearEnd", year: calendarYear(last.yearEndDate), row: last }
    : null;
}

/** The past years with Performance accounts that aren't closed: no year-end row, and not finalized
 *  in Performance. Latest first. */
export function openPastYears(
  performanceYears: Iterable<number>,
  closed: readonly { year: number }[],
  currentYear: number,
): number[] {
  const closedYears = new Set(closed.map((row) => row.year));
  return [...new Set(performanceYears)]
    .filter((year) => year < currentYear && !closedYears.has(year))
    .sort((a, b) => b - a);
}

/** The live row, else the as-of year's row (a finalized as-of year); null
 *  when neither exists (no portfolio snapshot yet: an earlier year's row is
 *  never read as today's). */
export function asOfYearRow<T extends { isCurrent: boolean; year: number }>(
  history: T[],
  asOfYear: number,
): T | null {
  return (
    history.find((h) => h.isCurrent) ??
    history.find((h) => h.year === asOfYear) ??
    null
  );
}
