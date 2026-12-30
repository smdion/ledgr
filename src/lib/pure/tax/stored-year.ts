/** Which stored year a calendar year reads. Import-free, so the migrator's bundle can use it. */

/**
 * The newest stored year at or before `year` (`earlier` runs oldest first, `newest` last), else
 * the oldest: a year before every stored one reads the oldest unchanged (never grown backward).
 */
export function storedYearFor<T>(
  earlier: readonly T[],
  newest: T,
  yearOf: (entry: T) => number,
  year: number,
): T {
  if (yearOf(newest) <= year) return newest;
  let picked = earlier[0] ?? newest;
  for (const entry of earlier) if (yearOf(entry) <= year) picked = entry;
  return picked;
}

/** `storedYearFor` over sorted, non-empty `years`: the newest ≤ `year`, else the oldest. */
export function storedYearOf(years: readonly number[], year: number): number {
  return storedYearFor(
    years.slice(0, -1),
    years[years.length - 1]!,
    (y) => y,
    year,
  );
}
