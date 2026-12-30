/** Writes a backup's rows: one table's insert, and a whole import in one transaction on each database. */
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../schema";
import type { Sourced } from "./backup-dialect";
import { encodeJsonbForPgImport } from "./jsonb-import";
import { assertReferencesHold } from "./restore-references-pg";
import {
  jsonColumnsFor,
  jsonbColumnsOnClient,
  missingJsonb,
  restoredValue,
} from "./restored-values";
import {
  lockTablesForTruncate,
  truncateTables,
  tablesWithIdColumn,
  validateColumns,
  execRaw,
} from "../compat";
import { lockHousehold } from "../household-lock";
import { VERSION_TABLE_NAMES, VERSION_TABLES } from "./version-tables";
import type { withInstallationRows } from "./installation-rows";

/** An INSERT's columns: the union of every row's keys, since a backup transform can append a
 *  row with other keys (rows[0] alone would drop columns or NULL a NOT NULL one). */
function unionColumns(rows: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) seen.add(k);
  }
  return [...seen];
}

/** Inserts one table's rows, 500 to a statement; returns how many. */
export async function insertRows(
  tx: Parameters<typeof execRaw>[0],
  tableName: string,
  rows: Record<string, unknown>[],
  from: Sourced<object>,
): Promise<number> {
  const columns = unionColumns(rows);
  validateColumns(tableName, columns);
  const jsonb = await jsonColumnsFor(tx, tableName, from.sourceDialect);
  const colList = columns.map((c) => `"${c}"`).join(", ");
  const BATCH_SIZE = 500;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const valueClauses = batch.map((row) => {
      const values = columns.map((col) =>
        restoredValue(row[col], jsonb.get(col)),
      );
      return sql`(${sql.join(values, sql.raw(", "))})`;
    });
    await execRaw(
      tx,
      sql`INSERT INTO ${sql.raw(`"${tableName}"`)} (${sql.raw(colList)}) VALUES ${sql.join(valueClauses, sql.raw(", "))}`,
    );
  }
  return rows.length;
}

export type BackupData = {
  schemaVersion: string;
  exportedAt: string;
  tables: Record<string, unknown[]>;
  // The dialect the export ran against; absent reads as this install's (withSourceDialect).
  sourceDialect?: "postgres" | "sqlite";
  householdOnly?: true; // exported by someone who isn't an admin (householdOnlyTables)
};
export type RawDb = Parameters<typeof withInstallationRows>[0];

export async function importBackupPg<N>(
  database: NodePgDatabase<typeof schema>,
  prepare: (tx: RawDb) => Promise<{ backup: Sourced<BackupData>; notes: N }>,
  user: string,
): Promise<{ restoredRows: number; notes: N }> {
  // Use a dedicated connection so TRUNCATE, SET session_replication_role,
  // and all INSERTs run on the same connection in a single transaction.
  const { pool } = await import("../index");
  if (!pool)
    throw new Error(
      "PG pool not available — importBackupPg requires PostgreSQL",
    );
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET session_replication_role = 'replica'");

    const tx = drizzle(client, { schema });
    // Before the tables' locks, as every write transaction takes it first.
    await lockHousehold(tx);
    await lockTablesForTruncate(tx, VERSION_TABLE_NAMES);
    const { backup, notes } = await prepare(tx);
    await truncateTables(tx, VERSION_TABLE_NAMES);

    let restoredRows = 0;
    const sortedTables = [...VERSION_TABLES].sort((a, b) => a.tier - b.tier);

    const jsonbCols = await jsonbColumnsOnClient(
      client,
      sortedTables.map((t) => t.name),
    );

    for (const tableEntry of sortedTables) {
      const rows = backup.tables[tableEntry.name] as Record<string, unknown>[]; // an older backup lacks newer tables
      if (!rows || rows.length === 0) continue;

      const tableJsonbCols = jsonbCols.get(tableEntry.name) ?? new Map();
      const columns = unionColumns(rows);
      validateColumns(tableEntry.name, columns);
      const colList = columns.map((c) => `"${c}"`).join(", ");
      const BATCH_SIZE = 500;

      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        const params: unknown[] = [];
        const valueClauses = batch.map((row) => {
          const placeholders = columns.map((col) => {
            const val = row[col];
            if (val === null || val === undefined)
              return missingJsonb(tableJsonbCols.get(col));
            if (tableJsonbCols.has(col)) {
              params.push(encodeJsonbForPgImport(val, backup.sourceDialect));
              return `$${params.length}::jsonb`;
            }
            params.push(val);
            return `$${params.length}`;
          });
          return `(${placeholders.join(", ")})`;
        });
        await client.query(
          `INSERT INTO "${tableEntry.name}" (${colList}) VALUES ${valueClauses.join(", ")}`,
          params,
        );
        restoredRows += batch.length;
      }
    }

    for (const tableName of tablesWithIdColumn(VERSION_TABLE_NAMES)) {
      await client.query(
        `SELECT setval(pg_get_serial_sequence('"${tableName}"', 'id'), COALESCE((SELECT MAX(id) FROM "${tableName}"), 0) + 1, false)`,
      );
    }

    await assertReferencesHold(client);
    await client.query("COMMIT");

    // Log import (non-critical)
    try {
      await database.insert(schema.changeLog).values({
        tableName: "state_versions",
        recordId: 0,
        fieldName: "import",
        oldValue: null,
        newValue: {
          action: "import",
          exportedAt: backup.exportedAt,
          // eslint-disable-next-line no-restricted-syntax -- Drizzle ORM jsonb column requires unknown type
        } as unknown,
        changedBy: user,
      });
    } catch {
      // Non-critical
    }

    return { restoredRows, notes };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    await client
      .query("SET session_replication_role = 'origin'")
      .catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function importBackupSqlite<N>(
  database: NodePgDatabase<typeof schema>,
  prepare: (tx: RawDb) => Promise<{ backup: Sourced<BackupData>; notes: N }>,
  user: string,
): Promise<{ restoredRows: number; notes: N }> {
  let restoredRows = 0;
  const sortedTables = [...VERSION_TABLES].sort((a, b) => a.tier - b.tier);

  const notes = await database.transaction(async (tx) => {
    const { backup, notes: checked } = await prepare(tx);
    await truncateTables(tx, VERSION_TABLE_NAMES);

    for (const tableEntry of sortedTables) {
      const rows = backup.tables[tableEntry.name] as Record<string, unknown>[]; // an older backup lacks newer tables
      if (!rows || rows.length === 0) continue;

      restoredRows += await insertRows(tx, tableEntry.name, rows, backup);
    }

    try {
      await tx.insert(schema.changeLog).values({
        tableName: "state_versions",
        recordId: 0,
        fieldName: "import",
        oldValue: null,
        newValue: {
          action: "import",
          exportedAt: backup.exportedAt,
          // eslint-disable-next-line no-restricted-syntax -- Drizzle ORM jsonb column requires unknown type
        } as unknown,
        changedBy: user,
      });
    } catch {
      // Non-critical
    }
    return checked;
  });

  return { restoredRows, notes };
}
