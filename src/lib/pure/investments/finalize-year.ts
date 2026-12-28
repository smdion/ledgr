/** What finalizing a Performance year writes: the finalized annual rows, and
 *  which snapshot stands for Dec 31. finalizePerformanceYear writes them in
 *  one transaction; next year's records are year-records'. */
import { rowColumns, type YearRow } from "./year-row-values";

/** A category's (or Portfolio's) annual_performance columns once finalized. */
export function finalizedAnnualFields(row: YearRow) {
  return {
    isFinalized: true,
    // Nothing reads the mark (currentRecordYear works the year out), but a row an earlier version
    // marked can't be finalized with it on: the table's check refuses both.
    isCurrentYear: false,
    ...rowColumns(row),
  };
}

/** Of the two snapshots bracketing Dec 31, the one nearest it, or none. */
export function nearestToYearEnd<T extends { snapshotDate: string }>(
  yearEndDate: string,
  candidates: (T | undefined)[],
): T[] {
  const daysFromYearEnd = (d: string) =>
    Math.abs(Date.parse(d) - Date.parse(yearEndDate));
  return candidates
    .filter((x) => x !== undefined)
    .sort(
      (a, b) =>
        daysFromYearEnd(a.snapshotDate) - daysFromYearEnd(b.snapshotDate),
    )
    .slice(0, 1);
}
