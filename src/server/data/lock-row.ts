/**
 * Locks held to the transaction's end, so read-merge-writes run one at a time (PostgreSQL; SQLite is serial). Order: job
 * (key share), salary profile, first budget profile, budget profile, relocation scenarios by id, contribution account or deduction, contribution profiles, performance years by
 * year, saved overrides set, people rows, onboarding_completed key, first Retirement profile, retirement settings; none reversed. Account mappings, profile choices and return rates precede all; savings funds and Authentik group names go alone.
 */
import { eq, sql, type SQL } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { isPostgres } from "@/lib/db/dialect";
import { execRaw } from "@/lib/db/compat";
import type { DbOrTx } from "@/lib/db";

/** First key of every lock here (two-key form): never collides with
 *  single-key locks such as mergeSettingAtomically's (data/settings.ts).
 *  "LDGR" in ASCII. */
const LOCK_NAMESPACE = 0x4c444752;

async function holdLock(tx: DbOrTx, query: SQL): Promise<void> {
  if (!isPostgres()) return;
  await execRaw(tx as never, query);
}

/** Call first inside `db.transaction(async (tx) => …)`, with that `tx`. */
export function lockForTransaction(tx: DbOrTx, name: string): Promise<void> {
  return holdLock(
    tx,
    sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}::int4, hashtext(${name}))`,
  );
}

/** Every read-merge-write of a connection's account mappings holds this one
 *  lock: a delete drops the mappings to its row from every service's list. */
export function lockAccountMappings(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "account-mappings");
}

/** Every write of the typed growth rates holds this one lock, an empty table included: a check
 *  over the whole table (a stale save is refused) runs one at a time. */
export function lockReturnRates(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "return-rates");
}

/** Moving or clearing the emergency fund mark, and nesting one fund in another, hold this one
 *  lock: the active marked fund neither holds goals nor is inside a fund, whichever commits first. */
export function lockSavingsFunds(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "savings-funds");
}

/** Deleting a profile and every save that picks one (making it active, a Plan, the Retirement
 *  budget, a salary change by year, the budget app's link) hold this one lock, taken first: a delete sees every pick of
 *  its profile, and a pick sees the profile still there. */
export function lockProfileChoices(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "profile-choices");
}

/** Call first in a save that picks one profile: NOT_FOUND when it's gone. */
export async function lockPickedProfile(
  tx: DbOrTx,
  table: PgTable & { id: PgColumn },
  id: number,
): Promise<void> {
  await lockProfileChoices(tx);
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
  await holdLock(
    tx,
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
