/** A year's contributions as a share of its gross income over the same period: the current
 *  year's so far over its pay so far (`ytdRatio` of the year). Null where the income isn't
 *  known, 0 with no contributions or no income. */
export function contributionRate(
  row: { grossIncome: number | null; isCurrent: boolean; ytdRatio: number },
  contributions: number | null | undefined,
): number | null {
  if (row.grossIncome === null) return null;
  if (!contributions || row.grossIncome <= 0) return 0;
  const partYear = row.isCurrent && row.ytdRatio > 0 && row.ytdRatio < 1;
  const pay = partYear ? row.grossIncome * row.ytdRatio : row.grossIncome;
  return contributions / pay;
}
