import { eq, sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { isPostgres, type Db, type DbOrTx } from "@/lib/db";
import { execRaw } from "@/lib/db/compat";
import { firstRow } from "@/lib/utils/first-row";
import { lockPickedProfile } from "@/server/data/lock-row";
import { storedRowId } from "@/lib/utils/stored-integer";
import {
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_TAX_FILING_STATUS,
  SK_TAX_FILING_STATUS_UPGRADE,
} from "@/lib/constants/settings-keys";

/** Every app setting. Returns the thenable query builder, for `Promise.all`. */
export function listAppSettings(db: DbOrTx) {
  return db.select().from(schema.appSettings);
}

/** Insert one app setting, or replace the whole stored value on a key conflict (SQLite and
 *  PostgreSQL alike); the saved row. To change part of a stored map without losing a
 *  concurrent writer's part, use `mergeSettingAtomically`. */
export function upsertSetting(
  db: Pick<Db, "insert"> | DbOrTx,
  key: string,
  value: unknown,
) {
  return db
    .insert(schema.appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
    .returning()
    .then(firstRow);
}

/** Save one app setting, or delete it on null (the default applies); the saved row, or null.
 *  The filing status also settles the upgrade marker, so the confirm prompt ends. The active
 *  Retirement Profile is refused when that profile is gone. All in one transaction. */
export function writeAppSetting(db: DbOrTx, key: string, value: unknown) {
  return db.transaction(async (tx) => {
    if (key === SK_ACTIVE_RETIREMENT_PROFILE_ID && value !== null)
      // A value that is no row id names no profile: no row has the id 0.
      await lockPickedProfile(
        tx,
        schema.retirementProfiles,
        storedRowId(value, 0),
      );
    if (key === SK_TAX_FILING_STATUS)
      await upsertSetting(tx, SK_TAX_FILING_STATUS_UPGRADE, "settled");
    if (value === null) {
      await tx
        .delete(schema.appSettings)
        .where(eq(schema.appSettings.key, key));
      return null;
    }
    return upsertSetting(tx, key, value);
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
