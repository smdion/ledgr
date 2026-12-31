import * as fs from "fs";
import * as nodeCrypto from "crypto";
import * as path from "path";
// esbuild bundles these into db-migrate.js (build:migrator), so the image's
// migrator runs the app's own code without src/ or the Next build.
import {
  DEMO_SCHEMA_MARKER_PREFIX,
  MIGRATION_STAMP_SUBQUERY,
  markerStampSql,
} from "./src/lib/db/migrate/demo-schema-marker";
import {
  parseSimulationPresets,
  pickApprovedCommunityFile,
  readTaxDataDir,
  reconcileReferenceRows,
  reconcileReferenceRowsSync,
  seedSimulationPresets,
  seedSimulationPresetsSync,
  SIMULATION_PRESETS_FILE,
  TAX_DATA_DIR,
  type RefQuery,
  type SimulationPresetsFile,
  type TaxDataFile,
} from "./src/lib/db/migrate/reference-reconcile-core";
import { readReturnRatesFile } from "./src/lib/db/migrate/reference-return-rates";
import { VERSION_TABLE_NAMES } from "./src/lib/db/backup/version-tables";
import { loadEnvFile } from "./src/lib/db/env-file";
import { MigrationRefusal } from "./src/lib/db/migrate/converter-refusal";
import {
  resolveWritableBackupDir,
  restrictBackupFile,
  writeBackupFile,
} from "./src/lib/db/backup/backup-file";
import {
  fileHash,
  pgRecordedHashes,
  sqliteRecordedHashes,
} from "./src/lib/db/migrate/migration-record";
import {
  MIGRATION_CONVERTERS,
  runConverterPg,
  runConverterSqlite,
} from "./src/lib/db/migrate/migration-converters";
import {
  SQL_TAG_ROW_COUNTS,
  tagRowCounts,
} from "./src/lib/db/migrate/sql-row-counts";
import {
  BRIDGE_PG,
  BRIDGE_SQLITE,
  BRIDGE_TAG,
} from "./src/lib/db/migrate/bridge-line";
import { writeStamp } from "./src/lib/utils/clock";

function log(
  level: "info" | "warn" | "error",
  event: string,
  data?: Record<string, unknown>,
) {
  const entry = { timestamp: new Date().toISOString(), level, event, ...data };
  if (level === "error") console.error(JSON.stringify(entry));
  else console.log(JSON.stringify(entry));
}

function getDialect(): "postgresql" | "sqlite" {
  const url = process.env.DATABASE_URL;
  if (
    url &&
    (url.startsWith("postgres://") || url.startsWith("postgresql://"))
  ) {
    return "postgresql";
  }
  return "sqlite";
}

/**
 * Reference-data reconcile: the tax data (tax-data/us-federal/, one file a
 * year, assembled by assembleTaxData) is
 * applied on every migrate, in public and in each live demo schema, so a new
 * tax year or a corrected figure reaches existing installs — without ever
 * touching a figure the household changed (see reconcileReferenceRows).
 * The Simulation presets (reference-data/) are seeded only where every
 * preset table is empty (see presetSeedSteps). Both come from
 * src/lib/db/migrate/reference-reconcile-core.ts, the code the app runs.
 */
function readTaxDataFile(): TaxDataFile {
  return readTaxDataDir(fs, path.resolve(TAX_DATA_DIR));
}

function readSimulationPresetsFile(): SimulationPresetsFile {
  return parseSimulationPresets(
    fs.readFileSync(path.resolve(SIMULATION_PRESETS_FILE), "utf-8"),
  );
}

// ---------------------------------------------------------------------------
// The pre-upgrade backup (PostgreSQL)
// ---------------------------------------------------------------------------

/** How many pre-upgrade backups to keep in the backup directory (newest first). */
const PRE_UPGRADE_BACKUPS_KEPT = 5;

/** Keep only the newest pre-upgrade backups — restart loops would otherwise pile them up. */
export function prunePreUpgradeBackups(backupDir: string): void {
  try {
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => /^pre-upgrade-backup-.*\.(json|db)$/.test(f))
      .sort()
      .reverse();
    for (const f of files.slice(PRE_UPGRADE_BACKUPS_KEPT)) {
      fs.unlinkSync(path.join(backupDir, f));
      log("info", "pre_upgrade_backup_pruned", { file: f });
    }
  } catch (err) {
    log("warn", "pre_upgrade_backup_prune_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Warn when a backup landed somewhere a container rebuild would erase. */
function warnIfEphemeral(backupPath: string): void {
  if (process.env.LEDGR_BACKUP_DIR || backupPath.startsWith("/app/data/"))
    return;
  log("error", "pre_upgrade_backup_not_persistent", {
    path: backupPath,
    message:
      "The pre-upgrade backup was written outside a persistent volume and will be lost when the container is recreated. Copy it out now, and set LEDGR_BACKUP_DIR to a mounted directory.",
  });
}

/** The pre-upgrade backup's read: a `date` column (OID 1082) as its stored
 *  "YYYY-MM-DD" text, never a Date node-pg parsed at local midnight, which
 *  JSON writes as the day before east of UTC. */
export function backupColumnTypes(
  types: typeof import("pg").types,
): import("pg").CustomTypesConfig {
  return {
    getTypeParser: ((oid: number, format?: "text" | "binary") =>
      oid === 1082
        ? (value: string) => value
        : types.getTypeParser(oid, format)) as typeof types.getTypeParser,
  };
}

/** Every versioned table, then each table a tag declares it drops that this
 *  database still holds: an earlier tag's restore, or the older image, reads it. */
export function preUpgradeBackupTables(present: ReadonlySet<string>) {
  const tags = [
    ...Object.keys(MIGRATION_CONVERTERS),
    ...Object.keys(SQL_TAG_ROW_COUNTS),
  ];
  const dropped = tags.flatMap((tag) =>
    tagRowCounts(tag).flatMap((r) => r?.drops ?? []),
  );
  const extra = dropped.filter((t) => present.has(t));
  return [...new Set([...VERSION_TABLE_NAMES, ...extra])];
}

/**
 * Export a JSON snapshot of every preUpgradeBackupTables table and write it to
 * disk (`pre-upgrade-backup-*.json`) — the safety net before any schema change.
 *
 * Read in one REPEATABLE READ, READ ONLY transaction so all tables come
 * from the same moment. Only a table that doesn't exist yet (added by the
 * migration about to run) is exported empty; any other read error fails
 * the backup rather than writing one with silently missing data.
 */
async function writePreMigrationBackupPg(
  client: import("pg").PoolClient,
  schemaVersion: string,
): Promise<string | null> {
  const tables: Record<string, unknown[]> = {};
  const columnTypes = backupColumnTypes((await import("pg")).types);
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: existing } = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    );
    const present = new Set(existing.map((r) => r.tablename));
    for (const tableName of preUpgradeBackupTables(present)) {
      if (!present.has(tableName)) {
        tables[tableName] = [];
        continue;
      }
      const { rows } = await client.query({
        text: `SELECT * FROM "${tableName}"`,
        types: columnTypes,
      });
      tables[tableName] = rows;
    }
    await client.query("COMMIT");
  } catch (readErr) {
    await client.query("ROLLBACK").catch(() => {});
    log("error", "pre_migration_backup_read_failed", {
      error: readErr instanceof Error ? readErr.message : String(readErr),
    });
    return null;
  }

  const backup = {
    schemaVersion,
    exportedAt: new Date().toISOString(),
    preUpgradeBackup: true,
    tables,
  };

  const backupDir = resolveWritableBackupDir();
  if (!backupDir) {
    log("error", "pre_migration_backup_no_writable_dir", {
      message:
        "No writable directory for the pre-upgrade backup (tried LEDGR_BACKUP_DIR, /app/data, /tmp, .). Set LEDGR_BACKUP_DIR to a writable volume mount.",
    });
    return null;
  }
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupPath = path.join(
      backupDir,
      `pre-upgrade-backup-${timestamp}.json`,
    );
    writeBackupFile(backupPath, JSON.stringify(backup));
    log("info", "pre_migration_backup_complete", {
      path: backupPath,
      tableCount: Object.keys(tables).length,
      totalRows: Object.values(tables).reduce(
        (sum, rows) => sum + rows.length,
        0,
      ),
    });
    warnIfEphemeral(backupPath);
    prunePreUpgradeBackups(backupDir);
    return backupPath;
  } catch (backupErr) {
    log("error", "pre_migration_backup_write_failed", {
      dir: backupDir,
      error: backupErr instanceof Error ? backupErr.message : String(backupErr),
    });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Supported upgrade path + schema checks (both dialects)
// ---------------------------------------------------------------------------

/** The database is from a release this one can't upgrade directly. Never
 *  swallowed — the migration stops with the database untouched. */
export class UpgradePathError extends Error {
  override name = "UpgradePathError";
}

/** `when` (generation time) is each applied migration's `created_at`, as
 *  Drizzle records it, so its latest-`created_at` check never takes an
 *  applied migration for pending, whatever the clock. */
type Journal = { entries: { idx: number; tag: string; when: number }[] };

function readJournal(migrationsFolder: string): Journal {
  return JSON.parse(
    fs.readFileSync(
      path.resolve(`${migrationsFolder}/meta/_journal.json`),
      "utf-8",
    ),
  );
}

/** Table → column names of a journal entry's drizzle snapshot. */
export function snapshotColumns(
  migrationsFolder: string,
  idx: number,
): Map<string, string[]> {
  const snap = JSON.parse(
    fs.readFileSync(
      path.resolve(
        `${migrationsFolder}/meta/${String(idx).padStart(4, "0")}_snapshot.json`,
      ),
      "utf-8",
    ),
  ) as {
    tables: Record<
      string,
      { name: string; columns: Record<string, { name: string }> }
    >;
  };
  return new Map(
    Object.values(snap.tables).map((t) => [
      t.name,
      Object.values(t.columns).map((c) => c.name),
    ]),
  );
}

/** What a snapshot has that the database doesn't ("table" or "table.column"). */
export function missingFromSnapshot(
  expected: Map<string, string[]>,
  actual: Map<string, Set<string>>,
): string[] {
  const missing: string[] = [];
  for (const [table, cols] of expected) {
    const have = actual.get(table);
    if (!have) {
      missing.push(table);
      continue;
    }
    for (const c of cols) if (!have.has(c)) missing.push(`${table}.${c}`);
  }
  return missing;
}

function columnMap(
  rows: { table_name: string; column_name: string }[],
): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!m.has(r.table_name)) m.set(r.table_name, new Set());
    m.get(r.table_name)!.add(r.column_name);
  }
  return m;
}

/** Where an install is: no household tables; on this journal; or at the end of
 *  the bridge's line, which the baseline replaced, to be moved onto this journal. */
export type InstallState = "fresh" | "current" | "bridge";

/** The words of each refusal (docs/OPS.md § Migration squashes). */
const NOT_THROUGH_BRIDGE =
  "This database hasn't been through Ledgr v0.12.8. This version opens only data that v0.12.8 or a later v0.12 has converted. Start v0.12.8 once on this database, then start this version again. If v0.12.8 asks for an earlier version, start that one first. If a newer Ledgr last used this database, start that version instead, or restore your last backup. Nothing has been changed.";
const FROM_NEWER =
  "This database was upgraded by a newer Ledgr. Start that version again. To go back to this one, restore the backup made before the upgrade. Nothing has been changed.";
const MIXED_RECORD =
  "This database's record mixes two versions of Ledgr. That happens when a backup is restored over a database that wasn't empty. Restore the backup into an empty database. Nothing has been changed.";
const incomplete = (names: readonly string[]) =>
  `This database is missing something every Ledgr v0.12.8 database has: ${names.join(", ")}. Restore a backup made before it went missing. Nothing has been changed.`;

/**
 * Where an install is, by the migrations it recorded; anything else is
 * refused here, before any backup or change. The bridge's record must be
 * complete: its migrations convert data and some change no column, so the
 * tables can't show that they ran. That is also why a lost record is refused.
 */
export function installState(
  journal: Journal,
  migrationsFolder: string,
  recordedHashes: ReadonlySet<string>,
  actual: Map<string, Set<string>>,
  crypto: typeof import("crypto"),
  bridge: ReadonlySet<string>,
): InstallState {
  if (!actual.has("people")) return "fresh";
  const own = journal.entries.map((entry) =>
    fileHash(crypto, `${migrationsFolder}/${entry.tag}.sql`),
  );
  const applied = own.filter((h) => h !== null && recordedHashes.has(h));
  const ofBridge = [...bridge].filter((h) => recordedHashes.has(h));
  const unknown = [...recordedHashes].filter(
    (h) => !own.includes(h) && !bridge.has(h),
  );
  // Until a baseline replaces them, the bridge's migrations are this journal's too.
  if (own.some((h) => h !== null && bridge.has(h))) {
    if (ofBridge.length < bridge.size || unknown.length > 0)
      throw new UpgradePathError(NOT_THROUGH_BRIDGE);
    return "current";
  }
  if (applied.length > 0) {
    if (ofBridge.length > 0) throw new UpgradePathError(MIXED_RECORD);
    if (unknown.length === 0) return "current";
    if (applied.length === own.length) throw new UpgradePathError(FROM_NEWER);
  } else if (ofBridge.length === bridge.size && unknown.length === 0) {
    const missing = missingFromSnapshot(
      snapshotColumns(migrationsFolder, journal.entries[0]!.idx),
      actual,
    );
    if (missing.length > 0) throw new UpgradePathError(incomplete(missing));
    return "bridge";
  }
  throw new UpgradePathError(NOT_THROUGH_BRIDGE);
}

/** Index names of a journal entry's drizzle snapshot. */
function snapshotIndexes(migrationsFolder: string, idx: number): string[] {
  const snap = JSON.parse(
    fs.readFileSync(
      path.resolve(
        `${migrationsFolder}/meta/${String(idx).padStart(4, "0")}_snapshot.json`,
      ),
      "utf-8",
    ),
  ) as {
    tables: Record<string, { indexes?: Record<string, { name: string }> }>;
  };
  return Object.values(snap.tables).flatMap((t) =>
    Object.values(t.indexes ?? {}).map((i) => i.name),
  );
}

/**
 * Every table, column and index of the snapshot of `last`, the latest entry
 * unless named.
 */
function assertSchemaComplete(
  journal: Journal,
  migrationsFolder: string,
  actual: Map<string, Set<string>>,
  actualIndexes: Set<string>,
  last = journal.entries.at(-1),
): void {
  if (!last) return;
  const missing = [
    ...missingFromSnapshot(snapshotColumns(migrationsFolder, last.idx), actual),
    ...snapshotIndexes(migrationsFolder, last.idx)
      .filter((name) => !actualIndexes.has(name))
      .map((name) => `index ${name}`),
  ];
  if (missing.length > 0)
    throw new Error(
      `Migration left the schema incomplete (missing ${missing.slice(0, 8).join(", ")}) — rolled back, nothing changed.`,
    );
}

/** assertSchemaComplete for a start with nothing pending: an install that
 *  is short of the snapshot (a migration recorded without its change, or a
 *  hand edit) is logged as an error for the admin, never thrown — refusing
 *  to start over drift would take the app down with no migration to blame. */
function warnIfSchemaIncomplete(
  journal: Journal,
  migrationsFolder: string,
  actual: Map<string, Set<string>>,
  actualIndexes: Set<string>,
): void {
  try {
    assertSchemaComplete(journal, migrationsFolder, actual, actualIndexes);
  } catch (err) {
    log("error", "schema_incomplete", {
      error: err instanceof Error ? err.message : String(err),
      note: "The database is missing parts of the current schema though no migration is pending. Restore a backup or ask for a repair migration.",
    });
  }
}

async function pgIndexes(
  client: import("pg").PoolClient,
): Promise<Set<string>> {
  const { rows } = await client.query<{ indexname: string }>(
    "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'",
  );
  return new Set(rows.map((r) => r.indexname));
}

async function pgColumns(
  client: import("pg").PoolClient,
): Promise<Map<string, Set<string>>> {
  const { rows } = await client.query<{
    table_name: string;
    column_name: string;
  }>(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
  );
  return columnMap(rows);
}

// What the baseline creates is already in a database from the bridge. Its
// replay skips only that. Anywhere else the same errors mean a migration
// didn't do its job.
const IGNORABLE_PG_CODES = new Set([
  "42P07", // duplicate_table (a table or an index)
  "42710", // duplicate_object (a constraint)
]);

/** The baseline over a database from the bridge: its statements inside the
 *  caller's transaction, each under a savepoint so an ignorable error skips
 *  only that statement. The caller checks the whole schema afterwards. */
async function replayBaselinePg(
  client: import("pg").PoolClient,
  sql: string,
): Promise<void> {
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s: string) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    await client.query("SAVEPOINT apply_stmt");
    try {
      await client.query(stmt);
      await client.query("RELEASE SAVEPOINT apply_stmt");
    } catch (stmtErr) {
      const code = (stmtErr as { code?: string }).code;
      if (code && IGNORABLE_PG_CODES.has(code)) {
        await client.query("ROLLBACK TO SAVEPOINT apply_stmt");
      } else {
        throw stmtErr;
      }
    }
  }
}

/** Run one pending migration file's statements inside the caller's
 *  transaction. Every error stops the migration: nothing is skipped. */
async function applyStatementsPg(
  client: import("pg").PoolClient,
  sql: string,
): Promise<void> {
  for (const stmt of sql
    .split("--> statement-breakpoint")
    .map((s: string) => s.trim())
    .filter(Boolean))
    await client.query(stmt);
}

/** A tag's data converter (migration-converters.ts) on PostgreSQL, inside
 *  the caller's transaction. `upgradeDay` is the run's one clock read. */
async function convertPg(
  client: import("pg").PoolClient,
  tag: string,
  phase: "beforeSql" | "afterSql",
  upgradeDay: Date,
): Promise<void> {
  const run = await runConverterPg(
    client,
    MIGRATION_CONVERTERS,
    tag,
    phase,
    upgradeDay,
  );
  if (run) log("info", "migration_conversion", { tag, ...run });
}

/** The migration table drizzle's migrator keeps, made if absent. */
async function createPgMigrationsTable(
  client: Pick<import("pg").PoolClient, "query">,
): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS drizzle`);
  await client.query(
    `CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id serial PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )`,
  );
}

/** What a start has to run, by where the install is (installState). */
type PendingRun = {
  journal: Journal;
  state: InstallState;
  /** The schema the database is at now: its pre-upgrade backup's label. */
  from: string;
  /** The tags to run, in order. */
  tags: ReadonlySet<string>;
};

/** Refuses an install this release can't upgrade; else what to run. Only an install on this
 *  journal keeps its record: a new one has none of its own, and one from the bridge starts a
 *  new one at the baseline. */
function pendingRun(
  migrationsFolder: string,
  recordedHashes: Set<string>,
  actual: Map<string, Set<string>>,
  bridge: ReadonlySet<string>,
): PendingRun {
  const journal = readJournal(migrationsFolder);
  const state = installState(
    journal,
    migrationsFolder,
    recordedHashes,
    actual,
    nodeCrypto,
    bridge,
  );
  const { pendingTags, lastAppliedTag } = pendingJournalEntries(
    journal,
    migrationsFolder,
    state === "current" ? recordedHashes : new Set(),
    nodeCrypto,
  );
  return {
    journal,
    state,
    from: lastAppliedTag ?? BRIDGE_TAG,
    tags: new Set(pendingTags),
  };
}

/** Names the backup a failed upgrade left, for the log. */
function logUpgradeFailed(err: unknown, backupPath: string | null): void {
  log("error", "upgrade_failed", {
    error: err instanceof Error ? err.message : String(err),
    ...(backupPath
      ? {
          message: `Nothing was changed; a backup was written to ${backupPath} before the failure.`,
          backupPath,
        }
      : {}),
  });
}

/**
 * Brings the schema to the journal's newest entry: refuses, backs up (none
 * written means stop), then runs every pending migration in ONE transaction
 * and checks each table, column and index of the newest snapshot before it
 * commits. Any failure rolls all of it back and stops the start, so the
 * previous image still runs against the database.
 *
 * A database from the bridge has everything the baseline creates, so the
 * baseline's replay skips what exists and is checked on its own; every other
 * migration runs strictly. Returns the backup's path, or null when none was
 * needed.
 */
async function upgradePg(
  client: import("pg").PoolClient,
  migrationsFolder: string,
  upgradeDay: Date,
): Promise<string | null> {
  const { journal, state, from, tags } = pendingRun(
    migrationsFolder,
    await pgRecordedHashes(client),
    await pgColumns(client),
    BRIDGE_PG,
  );
  const assertComplete = async (last?: Journal["entries"][number]) =>
    assertSchemaComplete(
      journal,
      migrationsFolder,
      await pgColumns(client),
      await pgIndexes(client),
      last,
    );
  if (tags.size === 0) {
    warnIfSchemaIncomplete(
      journal,
      migrationsFolder,
      await pgColumns(client),
      await pgIndexes(client),
    );
    return null;
  }

  let backupPath: string | null = null;
  if (state !== "fresh") {
    log("info", "pre_migration_backup_start", { pending: [...tags], from });
    backupPath = await writePreMigrationBackupPg(client, from);
    requireBackupOrAbort(backupPath);
  }

  await client.query("BEGIN");
  try {
    await createPgMigrationsTable(client);
    if (state !== "current")
      await client.query("DELETE FROM drizzle.__drizzle_migrations");
    for (const entry of journal.entries.filter((e) => tags.has(e.tag))) {
      const sql = fs.readFileSync(
        path.resolve(`${migrationsFolder}/${entry.tag}.sql`),
        "utf-8",
      );
      await convertPg(client, entry.tag, "beforeSql", upgradeDay);
      if (state === "bridge" && entry.idx === 0) {
        await replayBaselinePg(client, sql);
        await assertComplete(entry);
      } else await applyStatementsPg(client, sql);
      await convertPg(client, entry.tag, "afterSql", upgradeDay);
      await client.query(
        "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
        [
          nodeCrypto.createHash("sha256").update(sql).digest("hex"),
          String(entry.when),
        ],
      );
      log("info", "migration_applied", { tag: entry.tag });
    }
    await assertComplete();
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    logUpgradeFailed(err, backupPath);
    throw err;
  }
  return backupPath;
}

/**
 * Journal entries whose migration file hash isn't recorded yet, and the tag
 * of the last entry that is (the schema the database is at now).
 */
export function pendingJournalEntries(
  journal: { entries: { tag: string }[] },
  migrationsFolder: string,
  recordedHashes: Set<string>,
  crypto: typeof import("crypto"),
): { pendingTags: string[]; lastAppliedTag: string | null } {
  const pendingTags: string[] = [];
  let lastAppliedTag: string | null = null;
  for (const entry of journal.entries) {
    const sqlPath = path.resolve(`${migrationsFolder}/${entry.tag}.sql`);
    if (!fs.existsSync(sqlPath)) continue;
    const hash = crypto
      .createHash("sha256")
      .update(fs.readFileSync(sqlPath, "utf-8"))
      .digest("hex");
    if (recordedHashes.has(hash)) lastAppliedTag = entry.tag;
    else pendingTags.push(entry.tag);
  }
  return { pendingTags, lastAppliedTag };
}

/**
 * Stop before migrating when the pre-migration backup couldn't be written.
 * LEDGR_SKIP_PREMIGRATION_BACKUP=true proceeds anyway (an operator who has
 * their own backup, e.g. a pg_dump or volume snapshot).
 */
/** The pre-migration backup couldn't be written — always stops the migration. */
export class BackupRequiredError extends Error {
  override name = "BackupRequiredError";
}

export function requireBackupOrAbort(backupPath: string | null): void {
  if (backupPath) return;
  if (process.env.LEDGR_SKIP_PREMIGRATION_BACKUP === "true") {
    log("warn", "pre_migration_backup_skipped", {
      message:
        "No pre-migration backup could be written; continuing because LEDGR_SKIP_PREMIGRATION_BACKUP=true.",
    });
    return;
  }
  throw new BackupRequiredError(
    "Refusing to migrate: the pre-migration backup could not be written. The database has not been changed. Set LEDGR_BACKUP_DIR to a writable directory (or LEDGR_SKIP_PREMIGRATION_BACKUP=true if you have your own backup) and restart.",
  );
}

/** The migrator's run: the schema to the journal's newest tag, then the
 *  reference data, which is written for that tag's schema. */
export async function runPostgres() {
  await migratePostgresSchema();
  await reconcilePostgresReferenceData();
}

async function openPostgresPool() {
  const { Pool } = await import("pg");
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: false }
        : false,
  });
}

/** The schema step alone, as an install at an older tag holds it. */
export async function migratePostgresSchema() {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");

  const pool = await openPostgresPool();
  // The run's one clock read: the day every converter sees.
  const upgradeDay = writeStamp();

  try {
    // Before Drizzle's migrate(), which commits each file on its own and
    // checks nothing afterwards.
    let backupPath: string | null;
    const upgradeClient = await pool.connect();
    try {
      backupPath = await upgradePg(upgradeClient, "./drizzle", upgradeDay);
    } finally {
      upgradeClient.release();
    }

    // Drizzle's own migrate() — always a no-op after upgradePg, but
    // retained as a safety net for any edge cases.
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: "./drizzle" });

    log("info", "migrations_applied", { dialect: "postgresql" });

    // Drop stale demo schemas so they get rebuilt fresh from the public
    // schema's current structure on next activation. Demo schemas are
    // sandboxes the demo router (src/server/routers/demo.ts) builds with
    // CREATE TABLE LIKE public.x and stamps with the applied-migration
    // count and last hash, then its seeded day (src/lib/db/migrate/demo-schema-marker.ts);
    // any whose stamp doesn't match the current one was built for an older structure. Checked on
    // EVERY start, not just when a migration ran, so a failed drop is
    // retried — and it's fatal: a stale schema can't be left in place
    // (requests refuse to use it, but it must not linger silently).
    {
      const demoClient = await pool.connect();
      try {
        const { rows: stale } = await demoClient.query<{ nspname: string }>(
          `SELECT n.nspname FROM pg_namespace n
            WHERE n.nspname LIKE 'demo\\_%'
              AND ${markerStampSql("obj_description(n.oid, 'pg_namespace')")}
                  IS DISTINCT FROM $1 || ${MIGRATION_STAMP_SUBQUERY}
            ORDER BY n.nspname`,
          [DEMO_SCHEMA_MARKER_PREFIX],
        );
        for (const { nspname } of stale) {
          // Quote identifier to defend against schema names with special chars
          const quoted = '"' + nspname.replaceAll('"', '""') + '"';
          await demoClient.query(`DROP SCHEMA IF EXISTS ${quoted} CASCADE`);
          log("info", "demo_schema_dropped_for_rebuild", {
            schema: nspname,
            reason:
              "Built for an older schema — demo profile will be rebuilt fresh on next activation",
          });
        }
        if (stale.length > 0) {
          log("info", "demo_schemas_cleared", {
            count: stale.length,
            note: "Users with active demo profiles will need to re-activate via the UI",
          });
        }
      } catch (demoErr) {
        log("error", "demo_schema_cleanup_failed", {
          error: demoErr instanceof Error ? demoErr.message : String(demoErr),
        });
        throw new Error(
          `Couldn't drop stale demo schemas: ${demoErr instanceof Error ? demoErr.message : String(demoErr)}`,
        );
      } finally {
        demoClient.release();
      }
    }

    // Write upgrade banner flag if a pre-migration backup was created
    if (backupPath) {
      const flagClient = await pool.connect();
      try {
        await flagClient.query(
          `INSERT INTO app_settings (key, value)
           VALUES ('pre_upgrade_backup', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
          [
            JSON.stringify({
              path: backupPath,
              createdAt: new Date().toISOString(),
            }),
          ],
        );
        log("info", "upgrade_banner_flag_set", { path: backupPath });
      } catch (flagErr) {
        log("warn", "upgrade_banner_flag_failed", {
          error: flagErr instanceof Error ? flagErr.message : String(flagErr),
        });
      } finally {
        flagClient.release();
      }
    }
  } finally {
    await pool.end();
  }
}

async function reconcilePostgresReferenceData() {
  const pool = await openPostgresPool();
  try {
    // Reference-data reconcile: the tax-data file, in public and in each
    // live demo schema (demo reference data comes from the file, never from
    // the household's own rows). Fails the migrate loudly — a silently
    // skipped reconcile is how a seed fix never reaches prod.
    const seedClient = await pool.connect();
    try {
      const file = readTaxDataFile();
      const presets = readSimulationPresetsFile();
      // The growth rule is read, never stored: a file this image can't read fails the start.
      readReturnRatesFile();
      const pgQuery: RefQuery = async (text, params) => {
        let i = 0;
        const res = await seedClient.query(
          text.replace(/\?/g, () => `$${++i}`),
          params,
        );
        return res.rows as Record<string, unknown>[];
      };
      // One transaction per schema: a failure part-way leaves nothing half
      // applied (it's idempotent, but a mixed state shouldn't serve traffic).
      const inTransaction = async <T>(fn: () => Promise<T>): Promise<T> => {
        await seedClient.query("BEGIN");
        try {
          const out = await fn();
          await seedClient.query("COMMIT");
          return out;
        } catch (err) {
          await seedClient.query("ROLLBACK");
          throw err;
        }
      };
      // An approved community update newer than this image's file is
      // applied after it (the shipped file can't add what it doesn't have).
      const community = pickApprovedCommunityFile(
        (
          await seedClient.query<{ file_text: string }>(
            "SELECT file_text FROM tax_data_updates WHERE status = 'applied'",
          )
        ).rows,
        file.dataVersion,
      );
      const bothFiles = async () => {
        const seeded = await reconcileReferenceRows(
          pgQuery,
          "pg",
          file,
          "seed",
          !community,
        );
        const updated = community
          ? await reconcileReferenceRows(pgQuery, "pg", community, "community")
          : null;
        return {
          inserted: seeded.inserted + (updated?.inserted ?? 0),
          updated: seeded.updated + (updated?.updated ?? 0),
        };
      };
      const result = await inTransaction(bothFiles);
      // The presets go in after, in a transaction of their own.
      const seedPresets = () =>
        inTransaction(async () => ({
          presetRows: await seedSimulationPresets(pgQuery, "pg", presets),
        }));
      const { presetRows } = await seedPresets();
      log("info", "reference_data_reconciled", {
        dataVersion: file.dataVersion,
        communityDataVersion: community?.dataVersion ?? null,
        ...result,
        presetRows,
      });
      const { rows: demos } = await seedClient.query<{ nspname: string }>(
        `SELECT nspname FROM pg_namespace WHERE nspname LIKE 'demo\\_%'`,
      );
      for (const { nspname } of demos) {
        const schemaIdent = `"${nspname.replace(/"/g, '""')}"`;
        try {
          await seedClient.query(`SET search_path TO ${schemaIdent}`);
          await inTransaction(bothFiles);
          await seedPresets();
        } finally {
          await seedClient.query("SET search_path TO public");
        }
      }
      if (demos.length > 0)
        log("info", "demo_reference_data_reconciled", {
          schemas: demos.map((d) => d.nspname).join(", "),
        });
    } finally {
      seedClient.release();
    }
  } finally {
    await pool.end();
  }
}

/** A backup written but not made owner-only is still a backup: warn and migrate. */
function restrictBackupOrWarn(backupPath: string): void {
  try {
    restrictBackupFile(backupPath);
  } catch (err) {
    log("warn", "pre_migration_backup_mode_not_set", {
      path: backupPath,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Exact copy of the SQLite database (VACUUM INTO — consistent, includes the
 * migration journal). Restoring = stop Ledgr, put this file in place of the
 * database file, start the previous version.
 */
export function writePreMigrationBackupSqlite(
  sqlite: InstanceType<typeof import("better-sqlite3")>,
): string | null {
  const backupDir = resolveWritableBackupDir();
  if (!backupDir) {
    log("error", "pre_migration_backup_no_writable_dir", {
      message:
        "No writable directory for the pre-upgrade backup (tried LEDGR_BACKUP_DIR, /app/data, /tmp, .).",
    });
    return null;
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `pre-upgrade-backup-${timestamp}.db`);
  try {
    sqlite.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`);
    restrictBackupOrWarn(backupPath);
    log("info", "pre_migration_backup_complete", { path: backupPath });
    warnIfEphemeral(backupPath);
    prunePreUpgradeBackups(backupDir);
    return backupPath;
  } catch (err) {
    log("error", "pre_migration_backup_write_failed", {
      dir: backupDir,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

type SqliteDb = InstanceType<typeof import("better-sqlite3")>;

function sqliteColumns(sqlite: SqliteDb): Map<string, Set<string>> {
  return columnMap(
    sqlite
      .prepare(
        "SELECT m.name AS table_name, p.name AS column_name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table'",
      )
      .all() as { table_name: string; column_name: string }[],
  );
}

/** The SQLite twin of replayBaselinePg. SQLite skips a failed statement on
 *  its own, so no savepoint is needed. */
function replayBaselineSqlite(sqlite: SqliteDb, sql: string): void {
  for (const stmt of sql
    .split("--> statement-breakpoint")
    .map((s: string) => s.trim())
    .filter(Boolean))
    try {
      sqlite.exec(stmt);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes("already exists")) throw err;
    }
}

/** One SQLite migration transaction with foreign keys
 *  off: the pragma is a no-op inside a transaction, so a migration file's
 *  own PRAGMA foreign_keys=OFF does nothing, and a table recreate's DROP
 *  TABLE of a parent would fail or cascade-delete its children. Before
 *  commit, foreign_key_check refuses any broken reference the migration
 *  made (ones already there are logged, not blamed on it). */
function sqliteMigrationTransaction(sqlite: SqliteDb, body: () => void): void {
  type Broken = { table: string; rowid: number; parent: string; fkid: number };
  // Named by its key's columns, not fkid (renumbered when a recreate drops a
  // key; the parent alone can't tell two keys to one parent apart). rowid is
  // stable for an INTEGER PRIMARY KEY table.
  const check = () => {
    const columns = new Map<string, Map<number, string>>();
    return (sqlite.pragma("foreign_key_check") as Broken[]).map((b) => {
      let byId = columns.get(b.table);
      if (!byId) {
        byId = new Map();
        for (const f of sqlite
          .prepare(
            'SELECT id, "from" AS col FROM pragma_foreign_key_list(?) ORDER BY id, seq',
          )
          .all(b.table) as { id: number; col: string }[])
          byId.set(f.id, [byId.get(f.id), f.col].filter(Boolean).join(","));
        columns.set(b.table, byId);
      }
      return {
        ...b,
        key: `${b.table}:${b.rowid}:${b.parent}:${byId.get(b.fkid)}`,
      };
    });
  };
  sqlite.pragma("foreign_keys = OFF");
  try {
    sqlite.transaction(() => {
      const before = new Set(check().map((b) => b.key));
      if (before.size > 0)
        log("warn", "sqlite_foreign_keys_already_broken", {
          count: before.size,
        });
      body();
      const made = check().filter((b) => !before.has(b.key));
      if (made.length > 0)
        throw new Error(
          `Migration would break ${made.length} foreign key reference(s) (first: ${made[0]!.table} row ${made[0]!.rowid} → ${made[0]!.parent}). Nothing was changed.`,
        );
    })();
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}

/** Run one pending migration file's statements inside the caller's
 *  transaction. Every error stops the migration: nothing is skipped. */
function applyStatementsSqlite(sqlite: SqliteDb, sql: string): void {
  for (const stmt of sql
    .split("--> statement-breakpoint")
    .map((s: string) => s.trim())
    .filter(Boolean))
    sqlite.exec(stmt);
}

/** The SQLite twin of convertPg. */
function convertSqlite(
  sqlite: SqliteDb,
  tag: string,
  phase: "beforeSql" | "afterSql",
  upgradeDay: Date,
): void {
  const run = runConverterSqlite(
    sqlite,
    MIGRATION_CONVERTERS,
    tag,
    phase,
    upgradeDay,
  );
  if (run)
    log("info", "migration_conversion", { tag, dialect: "sqlite", ...run });
}

/** The index names a SQLite database has, as assertSchemaComplete reads
 *  them. */
function sqliteIndexes(sqlite: SqliteDb): Set<string> {
  return new Set(
    (
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
        .all() as { name: string }[]
    ).map((r) => r.name),
  );
}

/** The migration table drizzle's migrator keeps, made if absent. */
const CREATE_SQLITE_MIGRATIONS_TABLE =
  "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)";

/** The SQLite twin of upgradePg (see its docblock); its backup is an exact
 *  VACUUM INTO copy. */
function upgradeSqlite(
  sqlite: SqliteDb,
  migrationsFolder: string,
  upgradeDay: Date,
): string | null {
  const { journal, state, from, tags } = pendingRun(
    migrationsFolder,
    sqliteRecordedHashes(sqlite),
    sqliteColumns(sqlite),
    BRIDGE_SQLITE,
  );
  const assertComplete = (last?: Journal["entries"][number]) =>
    assertSchemaComplete(
      journal,
      migrationsFolder,
      sqliteColumns(sqlite),
      sqliteIndexes(sqlite),
      last,
    );
  if (tags.size === 0) {
    warnIfSchemaIncomplete(
      journal,
      migrationsFolder,
      sqliteColumns(sqlite),
      sqliteIndexes(sqlite),
    );
    return null;
  }

  let backupPath: string | null = null;
  if (state !== "fresh") {
    log("info", "pre_migration_backup_start", {
      pending: [...tags],
      from,
      dialect: "sqlite",
    });
    backupPath = writePreMigrationBackupSqlite(sqlite);
    requireBackupOrAbort(backupPath);
  }

  try {
    sqliteMigrationTransaction(sqlite, () => {
      sqlite.exec(CREATE_SQLITE_MIGRATIONS_TABLE);
      if (state !== "current")
        sqlite.prepare("DELETE FROM __drizzle_migrations").run();
      for (const entry of journal.entries.filter((e) => tags.has(e.tag))) {
        const sql = fs.readFileSync(
          path.resolve(`${migrationsFolder}/${entry.tag}.sql`),
          "utf-8",
        );
        convertSqlite(sqlite, entry.tag, "beforeSql", upgradeDay);
        if (state === "bridge" && entry.idx === 0) {
          replayBaselineSqlite(sqlite, sql);
          assertComplete(entry);
        } else applyStatementsSqlite(sqlite, sql);
        convertSqlite(sqlite, entry.tag, "afterSql", upgradeDay);
        sqlite
          .prepare(
            "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
          )
          .run(
            nodeCrypto.createHash("sha256").update(sql).digest("hex"),
            String(entry.when),
          );
        log("info", "migration_applied", { tag: entry.tag, dialect: "sqlite" });
      }
      assertComplete();
    });
  } catch (err) {
    logUpgradeFailed(err, backupPath);
    throw err;
  }
  return backupPath;
}

/** The migrator's run: the schema to the journal's newest tag, then the
 *  reference data, which is written for that tag's schema. */
export function runSQLite() {
  migrateSqliteSchema();
  reconcileSqliteReferenceData();
}

function openSqlite(): SqliteDb {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- dynamic require for SQLite dialect
  const Database = require("better-sqlite3");
  const dbPath = process.env.SQLITE_PATH ?? "data/ledgr.db";
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("synchronous = NORMAL");
  return sqlite;
}

/** The schema step alone, as an install at an older tag holds it. */
export function migrateSqliteSchema() {
  const sqlite = openSqlite();
  try {
    applySqliteSchema(sqlite);
  } finally {
    sqlite.close();
  }
}

function applySqliteSchema(sqlite: SqliteDb) {
  /* eslint-disable @typescript-eslint/no-require-imports -- dynamic require for SQLite dialect */
  const { drizzle } = require("drizzle-orm/better-sqlite3");
  const { migrate } = require("drizzle-orm/better-sqlite3/migrator");
  /* eslint-enable @typescript-eslint/no-require-imports */

  // The run's one clock read: the day every converter sees.
  const backupPath = upgradeSqlite(sqlite, "./drizzle-sqlite", writeStamp());

  // Drizzle's own migrate() — always a no-op after upgradeSqlite, but
  // retained as a safety net.
  const db = drizzle(sqlite);
  migrate(db, { migrationsFolder: "./drizzle-sqlite" });
  log("info", "migrations_applied", { dialect: "sqlite", path: sqlite.name });

  // Write upgrade banner flag if a backup was created
  if (backupPath) {
    try {
      sqlite
        .prepare(
          `INSERT INTO app_settings (key, value)
           VALUES ('pre_upgrade_backup', json(?))
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        )
        .run(
          JSON.stringify({
            path: backupPath,
            createdAt: new Date().toISOString(),
          }),
        );
      log("info", "upgrade_banner_flag_set", { path: backupPath });
    } catch (flagErr) {
      log("warn", "upgrade_banner_flag_failed", {
        error: flagErr instanceof Error ? flagErr.message : String(flagErr),
      });
    }
  }
}

/** The tax-data file. Mirrors the Postgres path: fails loudly rather than
 *  warn-and-continue. */
export function reconcileSqliteReferenceData() {
  const sqlite = openSqlite();
  try {
    const file = readTaxDataFile();
    const presets = readSimulationPresetsFile();
    // The growth rule is read, never stored: a file this image can't read fails the start.
    readReturnRatesFile();
    const run = (text: string, params: unknown[]) => {
      const stmt = sqlite.prepare(text);
      if (stmt.reader) return stmt.all(...params) as Record<string, unknown>[];
      stmt.run(...params);
      return [];
    };
    const community = pickApprovedCommunityFile(
      sqlite
        .prepare(
          "SELECT file_text FROM tax_data_updates WHERE status = 'applied'",
        )
        .all() as { file_text: string }[],
      file.dataVersion,
    );
    const result = sqlite.transaction(() => {
      const seeded = reconcileReferenceRowsSync(run, file, "seed", !community);
      const updated = community
        ? reconcileReferenceRowsSync(run, community, "community")
        : null;
      return {
        inserted: seeded.inserted + (updated?.inserted ?? 0),
        updated: seeded.updated + (updated?.updated ?? 0),
      };
    })();
    // The presets go in after, in a transaction of their own.
    const presetRows = sqlite.transaction(() =>
      seedSimulationPresetsSync(run, presets),
    )();
    log("info", "reference_data_reconciled", {
      dataVersion: file.dataVersion,
      communityDataVersion: community?.dataVersion ?? null,
      ...result,
      presetRows,
    });
  } finally {
    sqlite.close();
  }
}

async function run() {
  loadEnvFile();
  const dialect = getDialect();
  log("info", "migration_start", { dialect });

  try {
    if (dialect === "postgresql") {
      await runPostgres();
    } else {
      runSQLite();
    }
  } catch (err) {
    log("error", "migration_failed", {
      dialect,
      error: err instanceof Error ? err.message : String(err),
      code: (err as NodeJS.ErrnoException).code,
      ...(err instanceof MigrationRefusal
        ? { refused: err.refused, fields: err.fields }
        : {}),
    });
    process.exit(1);
  }
}

// Guard the top-level side effect so this file can be imported (e.g. by a
// test) without actually running a migration. Vitest sets VITEST=true for
// every test process; the real deploy entry point (`tsx db-migrate.ts`)
// never sets it, so this is a no-op for the actual migration pipeline.
if (!process.env.VITEST) {
  run();
}
