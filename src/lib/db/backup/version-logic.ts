/**
 * Version create, restore, export and import, each in one transaction; a restore or import reads
 * today's rows under its truncate's lock. Versions share the live database: keep external backups.
 */

import { sql, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../schema";
import { isPostgres } from "../dialect";
import { installBackupDialect } from "./backup-dialect";
import { BackupRefusal } from "./backup-refusal";
import { opensBackup, savedVersionNotOpened } from "./backup-version";
import {
  importBackupPg,
  importBackupSqlite,
  insertRows,
  type BackupData,
  type RawDb,
} from "./backup-writer";
import { ONE_SNAPSHOT, readVersionTables } from "./version-snapshot";
import {
  lockTablesForTruncate,
  truncateTables,
  resetSequences,
} from "../compat";
import { reconcileReferenceData } from "../migrate/reference-data";
import {
  VERSION_TABLE_NAMES,
  VERSION_TABLES,
  tablesTakenCount,
} from "./version-tables";
import { withInstallationRows } from "./installation-rows";
import { checkImportedValues, checkRestoredValues } from "./closed-set-columns";
import { log } from "@/lib/logger";
import { transformFromSource, withSourceDialect } from "./restore-source";
import { versionRetention } from "./version-retention";
import { writeStamp } from "@/lib/utils/clock";
import { readSchemaVersion } from "./schema-version";

/** The latest migration tag (readSchemaVersion); "unknown", logged, when the journal can't be read. */
function currentSchemaVersion(): string {
  try {
    return readSchemaVersion();
  } catch (err) {
    // During build or if journal is missing, fall back to a safe default
    log("warn", "schema_version_read_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return "unknown";
  }
}

/** Latest migration tag — derived from drizzle/meta/_journal.json at startup. */
const CURRENT_SCHEMA_VERSION = currentSchemaVersion();

type CreateVersionInput = {
  name: string;
  description?: string;
  type: "auto" | "manual";
  createdBy: string;
};

type VersionResult = {
  id: number;
  name: string;
  versionType: string;
  tableCount: number;
  totalRows: number;
  sizeEstimateBytes: number | null;
  createdAt: Date;
};

/** What the Versions page says a version holds. */
export function versionSize(tables: Record<string, unknown[]>) {
  const lists = Object.values(tables);
  return {
    tableCount: lists.length,
    totalRows: lists.reduce((sum, rows) => sum + rows.length, 0),
    sizeEstimateBytes: Buffer.byteLength(JSON.stringify(lists), "utf8"),
  };
}

/** Stores a version's tables, one row for each. */
export async function insertVersionTables(
  tx: Pick<NodePgDatabase<typeof schema>, "insert">,
  versionId: number,
  tables: Record<string, unknown[]>,
) {
  for (const [tableName, rows] of Object.entries(tables))
    await tx
      .insert(schema.stateVersionTables)
      .values({ versionId, tableName, rowCount: rows.length, data: rows });
}

export async function createVersion(
  database: NodePgDatabase<typeof schema>,
  input: CreateVersionInput,
): Promise<VersionResult> {
  // Read all tables from one snapshot + write the version in one transaction
  const result = await database.transaction(async (tx) => {
    const tables = await readVersionTables(tx);

    const rows = await tx
      .insert(schema.stateVersions)
      .values({
        name: input.name,
        description: input.description ?? null,
        versionType: input.type,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        ...versionSize(tables),
        createdBy: input.createdBy,
      })
      .returning();

    const version = rows[0]!;
    await insertVersionTables(tx, version.id, tables);
    return version;
  }, ONE_SNAPSHOT);

  // Post-commit: clean up old auto versions beyond retention
  await cleanupAutoVersions(database);

  return {
    id: result.id,
    name: result.name,
    versionType: result.versionType,
    tableCount: result.tableCount,
    totalRows: result.totalRows,
    sizeEstimateBytes: result.sizeEstimateBytes,
    createdAt: result.createdAt,
  };
}

async function cleanupAutoVersions(database: NodePgDatabase<typeof schema>) {
  try {
    const settings = await database.select().from(schema.appSettings);
    const retentionSetting = settings.find(
      (s) => s.key === "version_retention_count",
    );
    const retention = versionRetention(retentionSetting?.value);

    const autoVersions = await database
      .select({ id: schema.stateVersions.id })
      .from(schema.stateVersions)
      .where(eq(schema.stateVersions.versionType, "auto"))
      .orderBy(sql`${schema.stateVersions.createdAt} DESC`);

    if (autoVersions.length > retention) {
      const toDelete = autoVersions.slice(retention);
      for (const v of toDelete) {
        await database
          .delete(schema.stateVersions)
          .where(eq(schema.stateVersions.id, v.id));
      }
    }
  } catch (err) {
    log("warn", "cleanup_auto_versions_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Writes a stored version's tables over today's. Who can sign in stays (installation-rows.ts). */
export async function restoreVersion(
  database: NodePgDatabase<typeof schema>,
  versionId: number,
  user: string,
) {
  const [version] = await database
    .select()
    .from(schema.stateVersions)
    .where(eq(schema.stateVersions.id, versionId));

  if (!version) throw new Error(`Version ${versionId} not found`);
  if (!opensBackup(version.schemaVersion, CURRENT_SCHEMA_VERSION))
    throw new BackupRefusal(savedVersionNotOpened(versionId));

  const tableDatas = await database
    .select()
    .from(schema.stateVersionTables)
    .where(eq(schema.stateVersionTables.versionId, versionId));

  // Transform version-row data if it was created at an older schema version.
  // Every table the version lists goes in, an empty one as empty, as an import's.
  const rawTableMap: Record<string, unknown[]> = {};
  for (const t of tableDatas)
    rawTableMap[t.tableName] = Array.isArray(t.data) ? t.data : [];

  const source = { sourceDialect: installBackupDialect() };
  const { tables: transformedMap } = transformFromSource(
    rawTableMap,
    { from: version.schemaVersion, to: CURRENT_SCHEMA_VERSION },
    source.sourceDialect,
    version.createdAt,
  );

  // Rebuild the table data map with transformed data, including tables the
  // transform rebuilt that the version doesn't carry (e.g. a newer schema's).
  const tableDataMap = new Map<string, { data: unknown }>(
    tableDatas.map((t) => [t.tableName, { data: t.data }]),
  );

  // One transaction: if anything fails, the database is as it was before the restore.
  let restoredRows = 0;

  const notes = await database.transaction(async (tx) => {
    await lockTablesForTruncate(tx, VERSION_TABLE_NAMES);
    const { tables: checkedTables, ...checked } = checkRestoredValues(
      await withInstallationRows(tx, transformedMap, source),
    );
    for (const [tableName, data] of Object.entries(checkedTables))
      tableDataMap.set(tableName, { data });
    await truncateTables(tx, VERSION_TABLE_NAMES);

    const sortedTables = [...VERSION_TABLES].sort((a, b) => a.tier - b.tier);

    for (const tableEntry of sortedTables) {
      const tableData = tableDataMap.get(tableEntry.name);
      if (
        !tableData ||
        !Array.isArray(tableData.data) ||
        tableData.data.length === 0
      ) {
        continue;
      }

      const rows = tableData.data as Record<string, unknown>[];
      restoredRows += await insertRows(tx, tableEntry.name, rows, source);
    }

    await resetSequences(tx, VERSION_TABLE_NAMES);

    try {
      await tx.insert(schema.changeLog).values({
        tableName: "state_versions",
        recordId: versionId,
        fieldName: "restore",
        oldValue: null,
        // eslint-disable-next-line no-restricted-syntax -- Drizzle ORM jsonb column requires unknown type
        newValue: { action: "restore", versionName: version.name } as unknown,
        changedBy: user,
      });
    } catch {
      // Non-critical
    }
    return checked;
  });

  // The version's reference rows replaced today's: re-add any the seed has
  // that it lacks (a newer tax year), as the next start would.
  await reconcileReferenceData(database);

  const versioned = Object.fromEntries(tableDatas.map((t) => [t.tableName, 1]));
  const restoredTables = tablesTakenCount(versioned);
  return { restoredTables, restoredRows, ...notes };
}

export async function exportBackup(
  database: NodePgDatabase<typeof schema>,
): Promise<BackupData> {
  const tables = await database.transaction(readVersionTables, {
    ...ONE_SNAPSHOT,
    accessMode: "read only",
  });

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: writeStamp().toISOString(),
    tables,
    sourceDialect: installBackupDialect(),
  };
}

export async function importBackup(
  database: NodePgDatabase<typeof schema>,
  sent: BackupData,
  user: string,
) {
  const backup = withSourceDialect(sent);
  const { tables: transformedTables, transformed } = transformFromSource(
    backup.tables,
    { from: backup.schemaVersion, to: CURRENT_SCHEMA_VERSION },
    backup.sourceDialect,
    backup.exportedAt,
  );

  if (transformed) {
    log("info", "backup_import_transformed", {
      from: backup.schemaVersion,
      to: CURRENT_SCHEMA_VERSION,
    });
  }

  /** The backup as written, against today's rows read through the writing `tx` only. */
  const prepare = async (tx: RawDb) => {
    const { tables, ...checked } = checkImportedValues(
      await withInstallationRows(tx, transformedTables, backup),
    );
    // Validate structure — tables present in backup must be arrays
    for (const tableName of VERSION_TABLE_NAMES) {
      if (tables[tableName] !== undefined && !Array.isArray(tables[tableName]))
        throw new Error(`Backup table ${tableName} data must be an array`);
    }
    const schemaVersion = CURRENT_SCHEMA_VERSION;
    return { backup: { ...backup, schemaVersion, tables }, notes: checked };
  };

  const { notes, ...result } = isPostgres()
    ? await importBackupPg(database, prepare, user)
    : await importBackupSqlite(database, prepare, user);
  // The backup's reference rows replaced today's (see restoreVersion).
  await reconcileReferenceData(database);
  const restoredTables = tablesTakenCount(transformedTables);
  return { ...result, restoredTables, ...notes };
}
