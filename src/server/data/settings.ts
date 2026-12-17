import { eq, sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { isPostgres, type Db, type DbOrTx } from "@/lib/db";
import { execRaw } from "@/lib/db/compat";
import { firstRow } from "@/lib/utils/first-row";
import {
  SK_TAX_FILING_STATUS,
  SK_TAX_FILING_STATUS_UPGRADE,
} from "@/lib/constants/settings-keys";

/** Insert one app setting, or replace the whole stored value on a key
 *  conflict (SQLite and PostgreSQL alike). To change part of a stored map
 *  without losing a concurrent writer's part, use `mergeSettingAtomically`. */
export async function upsertSetting(
  db: Pick<Db, "insert"> | DbOrTx,
  key: string,
  value: unknown,
): Promise<void> {
  await db
    .insert(schema.appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } });
}

/** Save one app setting, or delete it on null (the default applies); the
 *  saved row, or null. A write of the household's filing status also settles
 *  the upgrade marker, in the same transaction, so the confirm prompt ends. */
export function writeAppSetting(db: Db, key: string, value: unknown) {
  return db.transaction(async (tx) => {
    if (key === SK_TAX_FILING_STATUS)
      await upsertSetting(tx, SK_TAX_FILING_STATUS_UPGRADE, "settled");
    if (value === null) {
      await tx
        .delete(schema.appSettings)
        .where(eq(schema.appSettings.key, key));
      return null;
    }
    return tx
      .insert(schema.appSettings)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
      .returning()
      .then(firstRow);
  });
}

/**
 * Read, change and write one app setting as a single step (one transaction, plus a
 * Postgres key lock), so concurrent writers of one map both stick. `change` returns
 * the new value, or null to leave it; returns what `change` returned.
 */
export function mergeSettingAtomically<T>(
  db: Db,
  key: string,
  change: (stored: unknown) => T,
): Promise<T> {
  // SQLite: the transaction queue is the lock (inside a running one, a savepoint).
  return db.transaction(async (tx) => {
    if (isPostgres())
      await execRaw(
        tx as never,
        sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`,
      );
    const [row] = await tx
      .select({ value: schema.appSettings.value })
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, key));
    const value = change(row?.value ?? null);
    if (value === null) return value;
    await upsertSetting(tx, key, value);
    return value;
  });
}
