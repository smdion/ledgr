import { asc, desc, eq, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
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
