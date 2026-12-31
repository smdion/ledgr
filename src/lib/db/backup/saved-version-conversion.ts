/** Saved versions inside the database, converted in place to this release's schema, each as a
 *  restore would. The release after the bridge has no code to read an older one. The migrator can't
 *  do it: its bundle holds no restore ladder. */
import path from "path";
import { asc, eq, ne, and } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../schema";
import { log } from "@/lib/logger";
import { isRow } from "../migrate/converter-rows";
import { installBackupDialect } from "./backup-dialect";
import { resolveWritableBackupDir, writeBackupFile } from "./backup-file";
import type { BackupData } from "./backup-writer";
import { transformFromSource } from "./restore-source";
import { readSchemaVersion } from "./schema-version";
import { insertVersionTables, versionSize } from "./version-logic";

type Db = NodePgDatabase<typeof schema>;
type SavedVersion = typeof schema.stateVersions.$inferSelect;

/** An error's start: the ladder's for an unknown version lists every known one. */
const ERROR_LENGTH = 300;

/** Converts every saved version an older release wrote. One that can't be converted stays as it
 *  is, is named in the log, and is tried again at the next start. */
export async function convertSavedVersions(db: Db): Promise<void> {
  const current = readSchemaVersion();
  const older = await db
    .select()
    .from(schema.stateVersions)
    .where(ne(schema.stateVersions.schemaVersion, current))
    .orderBy(asc(schema.stateVersions.id));
  if (older.length === 0) return;
  const folder = resolveWritableBackupDir();
  if (!folder) throw new Error("No writable folder to keep the originals in");

  let converted = 0;
  for (const version of older)
    try {
      await convertVersion(db, version, current, folder);
      converted++;
    } catch (err) {
      log("warn", "saved_version_not_converted", {
        id: version.id,
        name: version.name,
        schemaVersion: version.schemaVersion,
        error: String(err).slice(0, ERROR_LENGTH),
      });
    }
  log("info", "saved_versions_converted", {
    converted,
    leftAsTheyAre: older.length - converted,
    originalsIn: folder,
  });
}

/** Writes the version as stored into `folder`, as a backup file the Versions page can import. */
function writeOriginal(
  version: SavedVersion,
  tables: BackupData["tables"],
  folder: string,
) {
  const original: BackupData = {
    schemaVersion: version.schemaVersion,
    exportedAt: version.createdAt.toISOString(),
    tables,
    sourceDialect: installBackupDialect(),
  };
  // The schema version keeps a later release's conversion from overwriting this file.
  const stamp = `${original.exportedAt}-${version.schemaVersion}`;
  const fileName = `saved-version-${version.id}-${stamp.replace(/[^\w-]/g, "-")}.json`;
  writeBackupFile(path.join(folder, fileName), JSON.stringify(original));
}

/** Converts one version. Its original is written first, so a wrong conversion can be repaired and
 *  a version that can't be converted is still held outside the database. */
async function convertVersion(
  db: Db,
  version: SavedVersion,
  current: string,
  folder: string,
) {
  const saved = await db
    .select()
    .from(schema.stateVersionTables)
    .where(eq(schema.stateVersionTables.versionId, version.id));
  const tables = Object.fromEntries(saved.map((t) => [t.tableName, t.data]));
  writeOriginal(version, tables, folder);

  // A restore reads any other value as an empty table, which would lose it here.
  for (const [name, rows] of Object.entries(tables))
    if (!Array.isArray(rows) || !rows.every(isRow))
      throw new Error(`Its table ${name} isn't a list of rows`);
  const converted = transformFromSource(
    tables,
    { from: version.schemaVersion, to: current },
    installBackupDialect(),
    version.createdAt,
  ).tables;
  // A table the version lacks and the ladder adds empty stays out: a restore warns that it
  // empties a table the version has never held (restore-data-loss.ts).
  const kept = Object.fromEntries(
    Object.entries(converted).filter(
      ([name, rows]) => name in tables || rows.length > 0,
    ),
  );

  await db.transaction(async (tx) => {
    const relabelled = await tx
      .update(schema.stateVersions)
      .set({ schemaVersion: current, ...versionSize(kept) })
      .where(
        and(
          eq(schema.stateVersions.id, version.id),
          eq(schema.stateVersions.schemaVersion, version.schemaVersion),
        ),
      )
      .returning({ id: schema.stateVersions.id });
    if (relabelled.length !== 1)
      throw new Error("It changed while it was being converted");
    await tx
      .delete(schema.stateVersionTables)
      .where(eq(schema.stateVersionTables.versionId, version.id));
    await insertVersionTables(tx, version.id, kept);
  });
}
