/** The year-end row that today's Net Worth, Assets and Advice figures read. */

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
