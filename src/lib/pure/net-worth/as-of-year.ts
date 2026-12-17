/** The year-end row that today's Net Worth, Assets and Advice figures read. */

/** The live row, else the latest row; null with no rows. */
export function asOfYearRow<T extends { isCurrent: boolean }>(
  history: T[],
): T | null {
  return history.find((h) => h.isCurrent) ?? history.at(-1) ?? null;
}
