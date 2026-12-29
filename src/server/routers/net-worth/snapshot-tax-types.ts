/** Entry refuses a snapshot row whose tax type its account type doesn't hold
 *  (`taxTypeRefusals`), or a new row's owner not among the people; a restore
 *  never does, and the read counts it. */
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import type { z } from "zod/v4";
import {
  newRowRefusals,
  newRows,
  taxTypeRefusals,
  type RowFacts,
} from "@/lib/pure/accounts/tax-buckets/rebooked-rows";
import type { RequestScope } from "@/server/data/request-scope";
import { getPreviousRows } from "@/server/data/snapshot-rows";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { createPortfolioSnapshot } from "@/server/services/net-worth/snapshot-write";
import { personForSave } from "@/server/services/household/person-for-save";
import type { portfolioSnapshotInput } from "./portfolio-snapshot-input";

/** Creates a snapshot, refusing a row entered with a tax type its account
 *  type doesn't hold or an owner not among the people; one carried over
 *  from an earlier snapshot is not new (`newRows`). A row naming a new
 *  account needs the permission that adding one needs. */
export async function createCheckedPortfolioSnapshot(
  ctx: { db: Db; scope: Pick<RequestScope, "today" | "can"> },
  input: z.infer<typeof portfolioSnapshotInput>,
) {
  // The gate `performanceAccounts.create` and Update Performance have: this can add an account and
  // say where its year starts.
  if (
    input.accounts.some(
      (a) => a.newAccount || a.openedThatYear !== undefined,
    ) &&
    !ctx.scope.can("performance")
  )
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "performance permission required",
    });
  const rows = input.accounts.map((a) => ({
    ...a,
    subType: a.subType ?? null,
    performanceAccountId: a.performanceAccountId ?? null,
  }));
  const previousRows = await getPreviousRows(ctx.db, input.snapshotDate);
  const [refusal] = newRowRefusals(rows, previousRows);
  if (refusal)
    throw new TRPCError({ code: "BAD_REQUEST", message: refusal.message });
  const owners = new Set(
    newRows(rows, previousRows).map((r) => r.ownerPersonId),
  );
  for (const sent of owners)
    await personForSave(ctx.db, { sent }, "this snapshot");
  return createPortfolioSnapshot(ctx, input);
}

/** Refuses `candidate`, read beside its snapshot's other rows. */
export function refuseUnheldTaxType(
  candidate: RowFacts,
  otherRows: readonly RowFacts[],
): void {
  const refusal = taxTypeRefusals([...otherRows, candidate]).find(
    (r) => r.row === candidate,
  );
  if (refusal)
    throw new TRPCError({ code: "BAD_REQUEST", message: refusal.message });
}

/** Refuses giving row `rowId` the tax type `taxType`. A missing row is the
 *  update's own concern; the row's own stored tax type, re-sent unchanged,
 *  is no new data and is never refused. */
export async function refuseTaxTypeEdit(
  db: Db,
  rowId: number,
  taxType: PortfolioTaxType,
): Promise<void> {
  const [stored] = await db
    .select({ snapshotId: schema.portfolioAccounts.snapshotId })
    .from(schema.portfolioAccounts)
    .where(eq(schema.portfolioAccounts.id, rowId));
  if (!stored) return;
  const rows = (await getLatestSnapshot(db, stored.snapshotId))?.accounts;
  const edited = rows?.find((r) => r.portfolioAccountId === rowId);
  if (!rows || !edited || edited.taxType === taxType) return;
  refuseUnheldTaxType(
    { ...edited, taxType },
    rows.filter((r) => r !== edited),
  );
}
