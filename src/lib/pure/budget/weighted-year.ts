/** A weighted budget's year: each column's monthly value × the months it covers. A column with
 *  no value adds nothing. */
export function weightedYear(
  monthlyByColumn: readonly (number | null)[],
  columnMonths: readonly number[],
): number {
  return columnMonths.reduce((sum, months, column) => {
    const monthly = monthlyByColumn[column];
    return monthly == null ? sum : sum + monthly * months;
  }, 0);
}
