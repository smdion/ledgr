/** Tracked (Ledgr) account names, built once for every server view that lists accounts. */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { accountDisplayName } from "@/lib/utils/account-name";
import { ownerFromParts } from "@/lib/utils/part-owners";
import { getAllPeople } from "@/server/data/people";
import { withPlanPurchases } from "@/server/data/performance-rows";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import type { Reads } from "@/server/data/request-scope";
import type { DbOrTx } from "@/lib/db";

type TrackedAccount = {
  id: number;
  ownershipType: string;
  ownerPersonId: number | null;
};

/** The latest snapshot's active parts and their owners. */
async function readLatestParts(db: DbOrTx) {
  const pa = schema.portfolioAccounts;
  const latest = await getLatestSnapshotHead(db);
  if (latest === null) return [];
  return db
    .select({
      performanceAccountId: pa.performanceAccountId,
      ownerPersonId: pa.ownerPersonId,
    })
    .from(pa)
    .where(and(eq(pa.snapshotId, latest.id), eq(pa.isActive, true)));
}

function readTrackedAccounts(db: DbOrTx) {
  const p = schema.performanceAccounts;
  return db.select().from(p).orderBy(asc(p.displayOrder), asc(p.id));
}

/** Every tracked account's stored row, closed ones too, in no set order: for a lookup by id.
 *  A list a person sees is listTrackedAccounts. */
export function listPerformanceAccounts(db: DbOrTx) {
  return db.select().from(schema.performanceAccounts);
}

/** The accounts, each with `partsOwner`: its owner read from its parts in the
 *  latest snapshot (ownerFromParts), which accountDisplayName names it by. */
export async function withPartsOwner<A extends TrackedAccount>(
  reads: Reads,
  accounts: readonly A[],
): Promise<(A & { partsOwner: string | null })[]> {
  const [parts, people] = await Promise.all([
    reads.load(readLatestParts),
    reads.load(getAllPeople),
  ]);
  const names = new Map(people.map((x) => [x.id, x.name]));
  return accounts.map((a) => ({
    ...a,
    partsOwner: ownerFromParts(
      parts.filter((p) => p.performanceAccountId === a.id),
      names,
      a,
    ),
  }));
}

/** Every tracked (performance) account in display order, with `partsOwner`. */
export async function listTrackedAccounts(reads: Reads) {
  return withPartsOwner(reads, await reads.load(readTrackedAccounts));
}

/** listTrackedAccounts, each stock plan with its recorded purchases. */
export async function listAccountsWithPurchases(db: DbOrTx, reads: Reads) {
  const accounts = await listTrackedAccounts(reads);
  return reads.share("accounts-with-purchases", () =>
    withPlanPurchases(db, accounts),
  );
}

/** Each tracked (Ledgr) account's name, as every page shows it
 *  (accountDisplayName), in id order. */
export async function loadTrackedAccountNames(
  reads: Reads,
): Promise<Map<number, string>> {
  const named = [...(await listTrackedAccounts(reads))].sort(
    (a, b) => a.id - b.id,
  );
  return new Map(named.map((a) => [a.id, accountDisplayName(a)]));
}
