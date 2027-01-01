/** Reads a portfolio snapshot with its accounts and total. */
import { eq, desc, asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { parentCategoryFor } from "@/lib/config/account-types";
import { getLastSnapshotRow } from "@/server/data/snapshot-rows";
import { ownAccountName } from "@/lib/utils/account-name";
import { toNumber } from "@/lib/utils/numbers";
import type { Db, DbOrTx } from "@/lib/db";
import type { TaxBucketSnapshotAccount } from "@/lib/pure/accounts/tax-buckets/tax-buckets";

type SnapshotResult = {
  snapshot: typeof schema.portfolioSnapshots.$inferSelect;
  accounts: TaxBucketSnapshotAccount[];
  total: number;
};

/**
 * Fetch a specific snapshot by ID, or the latest if no ID is given.
 * Returns null if the snapshot doesn't exist.
 */
export async function getLatestSnapshot(
  db: Db,
  snapshotId?: number,
): Promise<SnapshotResult | null> {
  let snapshot: typeof schema.portfolioSnapshots.$inferSelect | undefined;
  if (snapshotId != null) {
    const rows = await db
      .select()
      .from(schema.portfolioSnapshots)
      .where(eq(schema.portfolioSnapshots.id, snapshotId))
      .limit(1);
    snapshot = rows[0];
  } else {
    snapshot = await getLastSnapshotRow(db);
  }
  if (!snapshot) return null;

  const rawAccounts = await db
    .select({
      portfolioAccountId: schema.portfolioAccounts.id,
      institution: schema.portfolioAccounts.institution,
      taxType: schema.portfolioAccounts.taxType,
      accountType: schema.portfolioAccounts.accountType,
      subType: schema.portfolioAccounts.subType,
      label: schema.portfolioAccounts.label,
      parentCategory: schema.portfolioAccounts.parentCategory,
      amount: schema.portfolioAccounts.amount,
      ownerPersonId: schema.portfolioAccounts.ownerPersonId,
      performanceAccountId: schema.portfolioAccounts.performanceAccountId,
      trackedLabel: schema.performanceAccounts.label,
      displayName: schema.performanceAccounts.displayName,
      tracked: schema.performanceAccounts,
      trackedOwnerName: schema.people.name,
    })
    .from(schema.portfolioAccounts)
    .leftJoin(
      schema.performanceAccounts,
      eq(
        schema.portfolioAccounts.performanceAccountId,
        schema.performanceAccounts.id,
      ),
    )
    .leftJoin(
      schema.people,
      eq(schema.performanceAccounts.ownerPersonId, schema.people.id),
    )
    .where(eq(schema.portfolioAccounts.snapshotId, snapshot.id))
    // Stable insertion order — matches the Snapshot History panel
    // (netWorth.listSnapshots) so the latest snapshot reads the same on both
    // surfaces and doesn't reshuffle after an inline balance edit.
    .orderBy(asc(schema.portfolioAccounts.id));

  // Where the row's type leaves it open, the performance account's parentCategory is
  // authoritative; the row's copy is used only when none is linked (an untracked account).
  const accounts: TaxBucketSnapshotAccount[] = rawAccounts.map(
    ({ tracked, trackedOwnerName, ...a }) => ({
      ...a,
      accountLabel: tracked && ownAccountName(tracked, trackedOwnerName),
      parentCategory: parentCategoryFor(
        a.accountType,
        tracked?.parentCategory ?? a.parentCategory,
      ),
      amount: toNumber(a.amount),
    }),
  );
  const total = accounts.reduce(
    (s: number, a: TaxBucketSnapshotAccount) => s + a.amount,
    0,
  );

  return { snapshot, accounts, total };
}

/** The latest snapshot's id and day by date (dates are unique), or null for none. */
export async function getLatestSnapshotHead(db: DbOrTx) {
  const s = schema.portfolioSnapshots;
  const [latest] = await db
    .select({ id: s.id, snapshotDate: s.snapshotDate })
    .from(s)
    .orderBy(desc(s.snapshotDate))
    .limit(1);
  return latest ?? null;
}
