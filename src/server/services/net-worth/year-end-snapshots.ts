/** Each year's last snapshot, which sets that year's ending balances, and the one that says what an
 *  account held as a year began. */
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { computeSnapshotEndingBalances } from "@/lib/pure/accounts/portfolio";
import {
  ownerKey,
  type YearEndSnapshot,
} from "@/lib/pure/investments/performance-checks";
import type { YearStart } from "@/lib/pure/investments/year-records";
import { portfolioByTaxLocationFrom } from "@/lib/pure/net-worth/tax-location";
import type { TaxLocationBreakdown } from "@/lib/pure/net-worth/year-end-rows";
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

/** Each of `years`' money by tax type and location in its own last snapshot. A year with none (it
 *  had none, or it was deleted) isn't there. */
export async function loadYearEndTaxSplits(
  db: DbOrTx,
  years: ReadonlySet<number>,
): Promise<Map<number, TaxLocationBreakdown>> {
  const last = [...(await lastSnapshotPerYear(db))].filter(([year]) =>
    years.has(year),
  );
  if (last.length === 0) return new Map();
  const a = schema.portfolioAccounts;
  const ids = last.map(([, { id }]) => id);
  const rows = await db
    .select()
    .from(a)
    .where(inArray(a.snapshotId, ids))
    .orderBy(asc(a.id));
  return new Map(
    last.map(([year, { id }]) => [
      year,
      portfolioByTaxLocationFrom(rows.filter((r) => r.snapshotId === id)),
    ]),
  );
}

/** What each account held as `year` began: its balance in the last snapshot before the year, or with
 *  none (a new install's first year) in the year's first snapshot. For an account that
 *  snapshot doesn't list, one added during the year, its own first balance with its day. */
export async function loadYearStarts(
  db: DbOrTx,
  year: number,
): Promise<Map<number, YearStart>> {
  const starts = new Map<number, YearStart>();
  const before = await getLastSnapshotRow(db, `${year - 1}-12-31`);
  if (before)
    for (const [account, balance] of computeSnapshotEndingBalances(
      await getSnapshotRows(db, before.id),
    ))
      starts.set(account, { balance, addedOn: null, unanswered: balance });
  const s = schema.portfolioSnapshots;
  const a = schema.portfolioAccounts;
  // One query, not one a snapshot: the Performance page reads this too.
  const ofYear = await db
    .select({
      date: s.snapshotDate,
      performanceAccountId: a.performanceAccountId,
      amount: a.amount,
    })
    .from(a)
    .innerJoin(s, eq(a.snapshotId, s.id))
    .where(
      and(
        gte(s.snapshotDate, `${year}-01-01`),
        lte(s.snapshotDate, `${year}-12-31`),
      ),
    )
    .orderBy(asc(s.snapshotDate), asc(a.id));
  const opening = before ? undefined : ofYear[0]?.date;
  for (const date of new Set(ofYear.map((row) => row.date)))
    for (const [account, balance] of computeSnapshotEndingBalances(
      ofYear.filter((row) => row.date === date),
    ))
      if (!starts.has(account))
        starts.set(account, {
          balance,
          addedOn: date === opening ? null : date,
          unanswered: before ? 0 : balance,
        });
  return starts;
}
