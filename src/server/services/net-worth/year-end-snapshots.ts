/** Each year's last snapshot, which sets that year's ending balances, and the one that says what an
 *  account held as a year began. */
import { and, asc, gte, inArray, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { computeSnapshotEndingBalances } from "@/lib/pure/accounts/portfolio";
import {
  ownerKey,
  type YearEndSnapshot,
} from "@/lib/pure/investments/performance-checks";
import { toNumber } from "@/lib/utils/numbers";
import {
  getLastSnapshotRow,
  getSnapshotRows,
} from "@/server/data/snapshot-rows";
import type { DbOrTx } from "@/lib/db";

/**
 * Each year's latest snapshot — the one that sets that year's ending
 * balances. The single rule for "the year's snapshot", shared by the
 * snapshot save, the year records and the Performance checks so they can't
 * disagree.
 */
export async function lastSnapshotPerYear(
  db: DbOrTx,
): Promise<Map<number, { id: number; date: string }>> {
  const all = await db
    .select({
      id: schema.portfolioSnapshots.id,
      date: schema.portfolioSnapshots.snapshotDate,
    })
    .from(schema.portfolioSnapshots);
  const last = new Map<number, { id: number; date: string }>();
  for (const s of all) {
    const y = parseInt(s.date.substring(0, 4), 10);
    const cur = last.get(y);
    if (!cur || s.date > cur.date) last.set(y, s);
  }
  return last;
}

/** Each year's latest snapshot balances, per account (as the sync totals
 *  them) and per account + person (for accounts held in parts). */
export async function loadYearEndSnapshots(
  db: DbOrTx,
): Promise<YearEndSnapshot[]> {
  const last = await lastSnapshotPerYear(db);
  if (last.size === 0) return [];
  const rows = await db
    .select({
      snapshotId: schema.portfolioAccounts.snapshotId,
      performanceAccountId: schema.portfolioAccounts.performanceAccountId,
      ownerPersonId: schema.portfolioAccounts.ownerPersonId,
      amount: schema.portfolioAccounts.amount,
    })
    .from(schema.portfolioAccounts)
    .where(
      inArray(
        schema.portfolioAccounts.snapshotId,
        Array.from(last.values(), (v) => v.id),
      ),
    )
    .orderBy(asc(schema.portfolioAccounts.id));
  return Array.from(last, ([year, snap]) => {
    const own = rows.filter((a) => a.snapshotId === snap.id);
    const byAccountOwner = new Map<string, number>();
    for (const a of own)
      if (a.performanceAccountId != null) {
        const k = ownerKey(a.performanceAccountId, a.ownerPersonId);
        byAccountOwner.set(
          k,
          (byAccountOwner.get(k) ?? 0) + toNumber(a.amount),
        );
      }
    return {
      year,
      date: snap.date,
      byAccount: computeSnapshotEndingBalances(own),
      byAccountOwner,
    };
  });
}

/** What each account held as `year` began. The last snapshot before it says, and an account that
 *  snapshot doesn't list was opened since. With none before it, the snapshots began during the year:
 *  each account's own first balance is the earliest one known. */
export async function loadYearStartBalances(
  db: DbOrTx,
  year: number,
): Promise<Map<number, number>> {
  const before = await getLastSnapshotRow(db, `${year - 1}-12-31`);
  if (before)
    return computeSnapshotEndingBalances(await getSnapshotRows(db, before.id));
  const s = schema.portfolioSnapshots;
  const ofYear = await db
    .select({ id: s.id })
    .from(s)
    .where(
      and(
        gte(s.snapshotDate, `${year}-01-01`),
        lte(s.snapshotDate, `${year}-12-31`),
      ),
    )
    .orderBy(asc(s.snapshotDate));
  const first = new Map<number, number>();
  for (const { id } of ofYear)
    for (const [account, balance] of computeSnapshotEndingBalances(
      await getSnapshotRows(db, id),
    ))
      if (!first.has(account)) first.set(account, balance);
  return first;
}
