/** A year's contributions as a share of its gross income. Null where the income isn't known, 0
 *  with no contributions or no income. `annualize` scales the current year's to a full year. */
export function contributionRate(
  row: { grossIncome: number | null; isCurrent: boolean; ytdRatio: number },
  contributions: number | null | undefined,
  annualize: boolean,
): number | null {
  if (row.grossIncome === null) return null;
  if (!contributions || row.grossIncome <= 0) return 0;
  const partYear = row.isCurrent && row.ytdRatio > 0 && row.ytdRatio < 1;
  const yearly =
    annualize && partYear ? contributions / row.ytdRatio : contributions;
  return yearly / row.grossIncome;
}
