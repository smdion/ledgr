/**
 * Brings the tables of a backup or a saved version to the current schema. One this Ledgr can't
 * open is refused first (backup-version.ts), so it starts from the bridge's schema or later.
 */

import { log } from "@/lib/logger";
import { BackupRefusal } from "./backup-refusal";
import { BACKUP_NOT_OPENED, opensBackup } from "./backup-version";
import { convertRestoredBackup } from "./restore-conversions";

type TableData = Record<string, unknown[]>;

type TransformResult = {
  tables: TableData;
  transformed: boolean;
  sourceVersion: string;
};

/** The backup's tables at the current schema. A backup at the current version takes every step
 *  too: each does nothing where its work is done. `madeAt` is when the backup was made. */
export function transformBackupToCurrentSchema(
  tables: TableData,
  label: string,
  currentVersion: string,
  madeAt?: string | Date,
): TransformResult {
  if (!opensBackup(label, currentVersion))
    throw new BackupRefusal(BACKUP_NOT_OPENED);

  log("info", "backup_transform_start", { from: label, to: currentVersion });

  // Rows copied one level deep, so the input is never changed
  const cloned: TableData = {};
  for (const [key, rows] of Object.entries(tables)) {
    cloned[key] = rows.map((row) => ({ ...(row as Record<string, unknown>) }));
  }
  convertRestoredBackup(cloned, madeAt);

  log("info", "backup_transform_complete", {
    from: label,
    to: currentVersion,
    tableCount: Object.keys(cloned).length,
  });

  return {
    tables: cloned,
    transformed: label !== currentVersion,
    sourceVersion: label,
  };
}
