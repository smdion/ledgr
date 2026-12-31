/** Tracked (Ledgr) account names, built once for every server view that lists accounts. */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { accountDisplayName, ownAccountName } from "@/lib/utils/account-name";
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

/** Every tracked account, closed ones too, in display order, with `accountLabel`: its name built
 *  from its own parts and its owner, which its year records are stored under. A list a person sees
 *  is listTrackedAccounts, which reads the owner from the account's parts. */
export async function listPerformanceAccounts(db: DbOrTx) {
  const p = schema.performanceAccounts;
  const rows = await db
    .select({ account: p, ownerName: schema.people.name })
    .from(p)
    .leftJoin(schema.people, eq(p.ownerPersonId, schema.people.id))
    .orderBy(asc(p.displayOrder), asc(p.id));
  return rows.map(({ account, ownerName }) => ({
    ...account,
    accountLabel: ownAccountName(account, ownerName),
  }));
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
  return withPartsOwner(reads, await reads.load(listPerformanceAccounts));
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
