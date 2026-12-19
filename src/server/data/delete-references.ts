/**
 * Cleanup for references kept in JSON blobs, which no FK can cascade: a
 * deleted row's budget-API mappings and its Contribution Profile active
 * fields. Call inside the delete's transaction.
 */
import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { AccountMapping } from "@/lib/db/schema";
import { mappingWithTypedIds } from "@/lib/pure/sync/account-mapping";
import type { DbOrTx } from "@/lib/db";
import { storedActiveFieldsBucket } from "@/lib/db/stored-active-fields";
import { lockAccountMappings, lockedRow } from "./lock-row";

/** The kind of Ledgr row a mapping can point at. */
export type MappedRow =
  | { performanceAccountId: number }
  | { assetId: number }
  | { debtId: number }
  | { loanId: number };

function pointsAt(m: AccountMapping, row: MappedRow): boolean {
  const t = mappingWithTypedIds(m);
  if ("performanceAccountId" in row)
    return t.performanceAccountId === row.performanceAccountId;
  if ("assetId" in row) return t.assetId === row.assetId;
  if ("debtId" in row) return t.debtId === row.debtId;
  return t.loanId === row.loanId;
}

/** Removes every budget-API mapping (any service) that points at `row`,
 *  read and written under the mappings' lock. */
export async function dropMappingsTo(
  db: DbOrTx,
  row: MappedRow,
): Promise<void> {
  await lockAccountMappings(db);
  const conns = await db
    .select({
      id: schema.apiConnections.id,
      accountMappings: schema.apiConnections.accountMappings,
    })
    .from(schema.apiConnections);
  for (const c of conns) {
    const mappings = c.accountMappings ?? [];
    const kept = mappings.filter((m) => !pointsAt(m, row));
    if (kept.length === mappings.length) continue;
    await db
      .update(schema.apiConnections)
      .set({ accountMappings: kept })
      .where(eq(schema.apiConnections.id, c.id));
  }
}

/** Removes `id`'s entry under `entityType` from every Contribution Profile, each read under its
 *  row lock in id order, so a save of the profile at the same moment stays. */
export async function dropContributionActiveFields(
  tx: DbOrTx,
  entityType: "contributionAccounts" | "deductions",
  id: number,
): Promise<void> {
  const profiles = await tx
    .select({ id: schema.contributionProfiles.id })
    .from(schema.contributionProfiles)
    .orderBy(asc(schema.contributionProfiles.id));
  const key = String(id);
  for (const { id: profileId } of profiles) {
    const p = await lockedRow(tx, schema.contributionProfiles, profileId);
    if (!p) continue;
    // By key, unread: a root or bucket that isn't an object stays as stored,
    // and the write keeps every other entry and key as stored.
    const byEntity = storedActiveFieldsBucket(
      p.contributionActiveFields,
      entityType,
    );
    if (!byEntity || !(key in byEntity)) continue;
    const { [key]: _drop, ...rest } = byEntity;
    await tx
      .update(schema.contributionProfiles)
      .set({
        contributionActiveFields: {
          ...p.contributionActiveFields,
          [entityType]: rest,
        },
      })
      .where(eq(schema.contributionProfiles.id, p.id));
  }
}
