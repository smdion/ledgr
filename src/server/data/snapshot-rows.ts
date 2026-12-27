import { asc, desc, eq, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";
import type { DbOrTx } from "@/lib/db";

/** The last snapshot, without its accounts; with a day, the last one on or
 *  before it. */
export async function getLastSnapshotRow(
  db: DbOrTx,
  onOrBefore?: string,
): Promise<typeof schema.portfolioSnapshots.$inferSelect | undefined> {
  const s = schema.portfolioSnapshots;
  const [last] = await db
    .select()
    .from(s)
    .where(
      onOrBefore === undefined ? undefined : lte(s.snapshotDate, onOrBefore),
    )
    .orderBy(desc(s.snapshotDate))
    .limit(1);
  return last;
}

/** The rows a snapshot dated `snapshotDate` follows: the last snapshot's on or
 *  before that day, then the latest's for the parts that one doesn't hold. The
 *  New Snapshot form starts from the same rows. */
export async function getPreviousRows(db: DbOrTx, snapshotDate: string) {
  const before = await getLastSnapshotRow(db, snapshotDate);
  const latest = await getLastSnapshotRow(db);
  const own = before ? await getSnapshotRows(db, before.id) : [];
  if (!latest || latest.id === before?.id) return own;
  const held = new Set(own.map(snapshotAccountKey));
  const later = await getSnapshotRows(db, latest.id);
  return [...own, ...later.filter((r) => !held.has(snapshotAccountKey(r)))];
}

/** A snapshot's rows by id, the order they were saved and the one
 *  `getLatestSnapshot` lists: a sum over them adds in one order on either
 *  database, where PostgreSQL's scan order drifts after an update. */
export async function getSnapshotRows(db: DbOrTx, snapshotId: number) {
  return db
    .select()
    .from(schema.portfolioAccounts)
    .where(eq(schema.portfolioAccounts.snapshotId, snapshotId))
    .orderBy(asc(schema.portfolioAccounts.id));
}
