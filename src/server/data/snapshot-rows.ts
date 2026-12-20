import { asc, desc, eq, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { snapshotAccountKey } from "@/lib/pure/accounts/portfolio";
import { calendarYear } from "@/lib/utils/date";
import type { DbOrTx } from "@/lib/db";

/** The last snapshot, without its accounts; with a year, the last one on or
 *  before that year's Dec 31. */
export async function getLastSnapshotRow(
  db: DbOrTx,
  year?: number,
): Promise<typeof schema.portfolioSnapshots.$inferSelect | undefined> {
  const s = schema.portfolioSnapshots;
  const [last] = await db
    .select()
    .from(s)
    .where(
      year === undefined ? undefined : lte(s.snapshotDate, `${year}-12-31`),
    )
    .orderBy(desc(s.snapshotDate))
    .limit(1);
  return last;
}

/** The rows a snapshot dated `snapshotDate` follows: its own year's last
 *  snapshot's, then the latest's for the parts that one doesn't hold. A Dec 31
 *  snapshot saved after a January one follows December's rows first. */
export async function getPreviousRows(db: DbOrTx, snapshotDate: string) {
  const yearLast = await getLastSnapshotRow(db, calendarYear(snapshotDate));
  const latest = await getLastSnapshotRow(db);
  const own = yearLast ? await getSnapshotRows(db, yearLast.id) : [];
  if (!latest || latest.id === yearLast?.id) return own;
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
