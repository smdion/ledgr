/** Tracked (Ledgr) account names, built once for every server view that lists accounts. */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { accountDisplayName, ownerFromParts } from "@/lib/utils/account-name";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import type { Db } from "@/lib/db";

type TrackedAccount = {
  id: number;
  ownershipType: string;
  ownerPersonId: number | null;
};

/** The accounts, each with `partsOwner`: its owner read from its parts in the
 *  latest snapshot (ownerFromParts), which accountDisplayName names it by. */
export async function withPartsOwner<A extends TrackedAccount>(
  db: Db,
  accounts: A[],
): Promise<(A & { partsOwner: string | null })[]> {
  const pa = schema.portfolioAccounts;
  const latestId = (await getLatestSnapshotHead(db))?.id ?? null;
  const [parts, people] = await Promise.all([
    latestId === null
      ? []
      : db
          .select({
            performanceAccountId: pa.performanceAccountId,
            ownerPersonId: pa.ownerPersonId,
          })
          .from(pa)
          .where(and(eq(pa.snapshotId, latestId), eq(pa.isActive, true))),
    db
      .select({ id: schema.people.id, name: schema.people.name })
      .from(schema.people),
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
export async function listTrackedAccounts(db: Db) {
  const p = schema.performanceAccounts;
  const rows = await db
    .select()
    .from(p)
    .orderBy(asc(p.displayOrder), asc(p.id));
  return withPartsOwner(db, rows);
}

/** Each tracked (Ledgr) account's name, as every page shows it (accountDisplayName). */
export async function loadTrackedAccountNames(
  db: Db,
): Promise<Map<number, string>> {
  const p = schema.performanceAccounts;
  const perf = await db
    .select({
      id: p.id,
      accountType: p.accountType,
      subType: p.subType,
      label: p.label,
      institution: p.institution,
      displayName: p.displayName,
      accountLabel: p.accountLabel,
      ownershipType: p.ownershipType,
      ownerPersonId: p.ownerPersonId,
    })
    .from(p);
  const named = await withPartsOwner(db, perf);
  return new Map(named.map((a) => [a.id, accountDisplayName(a)]));
}
