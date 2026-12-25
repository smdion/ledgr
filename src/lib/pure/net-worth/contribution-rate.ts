/** A year's contributions as a share of its pay over the same period: the current year's so far
 *  over its pay so far, a past year's over its gross income (`paySoFar` holds both). 0 with no
 *  contributions; null where the pay isn't known, or with contributions and no pay yet. */
export function contributionRate(
  row: { paySoFar: number | null },
  contributions: number | null | undefined,
): number | null {
  if (row.paySoFar === null) return null;
  if (!contributions) return 0;
  if (row.paySoFar <= 0) return null;
  return contributions / row.paySoFar;
}
