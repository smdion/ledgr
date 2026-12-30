/**
 * Rows read under their own lock. Write transactions already run one at a time
 * (lib/db/household-lock.ts); a row's lock makes a single-statement save, which takes no other
 * lock, wait for the transaction that is merging into the row.
 */
import { eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { isPostgres } from "@/lib/db/dialect";
import { execRaw } from "@/lib/db/compat";
import type { DbOrTx } from "@/lib/db";

/** Call in a save that picks one profile: NOT_FOUND when it's gone. */
export async function lockPickedProfile(
  tx: DbOrTx,
  table: PgTable & { id: PgColumn },
  id: number,
): Promise<void> {
  if (!(await lockedRow(tx, table, id)))
    throw new TRPCError({ code: "NOT_FOUND", message: "Profile not found" });
}

/** A row about to be merged into, read under its lock (`SELECT … FOR UPDATE`): a row's
 *  stored JSON changes only through this read. Undefined when the row is gone. */
export async function lockedRow<T extends PgTable & { id: PgColumn }>(
  tx: DbOrTx,
  table: T,
  id: number,
): Promise<T["$inferSelect"] | undefined> {
  if (isPostgres())
    await execRaw(
      tx as never,
      sql`SELECT 1 FROM ${table} WHERE ${table.id} = ${id} FOR UPDATE`,
    );
  const rows = await tx
    .select()
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- drizzle's from() takes no generic table; the rows are T's select shape (below)
    .from(table as PgTable)
    .where(eq(table.id, id));
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- a select of all of T's columns is T's select shape
  return (rows as T["$inferSelect"][])[0];
}
