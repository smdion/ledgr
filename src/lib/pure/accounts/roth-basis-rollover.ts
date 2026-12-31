/**
 * Roth basis by year: each (account, owner) pair's current row is its latest year's, and a year's
 * close carries the year's rows into the next.
 */
export type RothBasisRollupRow = {
  id: number;
  performanceAccountId: number;
  ownerPersonId: number;
  year: number;
  contributionBasis: number;
  conversionBasis: number;
};

function pairKey(performanceAccountId: number, ownerPersonId: number): string {
  return `${performanceAccountId}|${ownerPersonId}`;
}

/** One (account, owner) pair's current row: its latest year's. */
export function selectCurrentRothBasisRow(
  rowsForPair: RothBasisRollupRow[],
): RothBasisRollupRow | null {
  return rowsForPair.reduce<RothBasisRollupRow | null>(
    (latest, r) => (latest && latest.year >= r.year ? latest : r),
    null,
  );
}

/**
 * Build a Map<"accountId|ownerId", RothBasisRollupRow> of the current row per
 * pair, from the full flat row history across all accounts/owners.
 * Selection is per-pair — different pairs can have different histories.
 */
export function buildCurrentRothBasisMap(
  allRows: RothBasisRollupRow[],
): Map<string, RothBasisRollupRow> {
  const byPair = new Map<string, RothBasisRollupRow[]>();
  for (const r of allRows) {
    const key = pairKey(r.performanceAccountId, r.ownerPersonId);
    const arr = byPair.get(key) ?? [];
    arr.push(r);
    byPair.set(key, arr);
  }
  const result = new Map<string, RothBasisRollupRow>();
  for (const [key, rows] of byPair) {
    const current = selectCurrentRothBasisRow(rows);
    if (current) result.set(key, current);
  }
  return result;
}

type SeedRothBasisRow = {
  performanceAccountId: number;
  ownerPersonId: number;
  year: number;
  contributionBasis: string;
  conversionBasis: string;
};

/**
 * The next-year rows a year's close adds. Row-driven (no row → never a $0 one); a next-year row
 * that exists is kept.
 */
export function computeRothBasisRollover(
  rowsAtYear: RothBasisRollupRow[],
  existingNextYearPairs: Set<string>,
): SeedRothBasisRow[] {
  return rowsAtYear
    .filter(
      (r) =>
        !existingNextYearPairs.has(
          pairKey(r.performanceAccountId, r.ownerPersonId),
        ),
    )
    .map((r) => ({
      performanceAccountId: r.performanceAccountId,
      ownerPersonId: r.ownerPersonId,
      year: r.year + 1,
      contributionBasis: r.contributionBasis.toFixed(2),
      conversionBasis: r.conversionBasis.toFixed(2),
    }));
}
