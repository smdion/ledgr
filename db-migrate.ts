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
  restrictBackupFile,
  writeBackupFile,
} from "./src/lib/db/backup/backup-file";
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
  SQUASHED_LINE_TIP,
  SQUASHED_PG,
  SQUASHED_SQLITE,
  type SquashedLine,
} from "./src/lib/db/migrate/squashed-lines";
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
// Squash upgrade detection + backup (PostgreSQL)
// ---------------------------------------------------------------------------

type SquashResult = {
  backupPath: string | null;
  schemaVersion: string | null;
  wasSquash: boolean;
};

/**
 * First directory that actually accepts a write, from an ordered candidate
 * list. The pre-upgrade backup is the safety net before a destructive
 * squash / DROP, so "the directory exists" is not enough: in a container
 * with a read-only rootfs `/app/data` can be present but not a writable
 * mount, and `writeFileSync` there throws EROFS.
 *
 *  1. `LEDGR_BACKUP_DIR` — point this at a writable volume mount in the
 *     deployment (what a read-only-rootfs container needs).
 *  2. `/app/data` — the default data directory; works when it IS a writable
 *     mount.
 *  3. `/tmp` — last resort that still beats no backup: it survives the
 *     migration run (long enough for an operator to copy the file out),
 *     just not a container restart. Usually a tmpfs even on a read-only
 *     rootfs.
 *  4. `.` — local/dev.
 *
 * Returns `null` only when every candidate rejects a probe write — a
 * genuinely unwritable environment, which the callers log at error level.
 */
function resolveWritableBackupDir(): string | null {
  const candidates = [
    process.env.LEDGR_BACKUP_DIR,
    "/app/data",
    "/tmp",
    ".",
  ].filter((d): d is string => !!d && d.trim().length > 0);
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, `.pre-upgrade-backup-probe-${process.pid}`);
      fs.writeFileSync(probe, "");
      fs.unlinkSync(probe);
      return dir;
    } catch {
      // not writable — try the next candidate
    }
  }
  return null;
}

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
 * disk — the safety net before any schema change (squash or normal
 * upgrade). Same "pre-upgrade-backup-*.json" format from every call site.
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

function fileHash(
  crypto: typeof import("crypto"),
  filePath: string,
): string | null {
  const p = path.resolve(filePath);
  if (!fs.existsSync(p)) return null;
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(p, "utf-8"))
    .digest("hex");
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

/** A snapshot's columns in the form the database's are read in. */
const asSets = (m: Map<string, string[]>) =>
  new Map([...m].map(([table, cols]) => [table, new Set(cols)]));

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

/**
 * Where an existing database's schema is, by the journal: the last entry
 * whose file hash is recorded, else the last entry whose snapshot's tables
 * and columns are all present and none of the columns it drops is (a
 * journal cleared by a failed run), else — the baseline's schema — the
 * squashed line's tip. The label restore transforms key on: a database not
 * yet past a drop must never be labelled at or after it, or its backup
 * would skip the restore step that removes the dropped column. An entry
 * that changes no column is passed over: the columns can't show that its
 * data was converted, so a restore converts it again, as the replay does.
 */
export function schemaLabel(
  journal: Journal,
  migrationsFolder: string,
  recordedHashes: Set<string>,
  actual: Map<string, Set<string>>,
  crypto: typeof import("crypto"),
): string {
  const { lastAppliedTag } = pendingJournalEntries(
    journal,
    migrationsFolder,
    recordedHashes,
    crypto,
  );
  if (lastAppliedTag) return lastAppliedTag;
  for (const entry of [...journal.entries].reverse()) {
    if (entry.idx === 0) break;
    const at = snapshotColumns(migrationsFolder, entry.idx);
    if (missingFromSnapshot(at, actual).length > 0) continue;
    const before = snapshotColumns(migrationsFolder, entry.idx - 1);
    if (
      missingFromSnapshot(at, asSets(before)).length === 0 &&
      missingFromSnapshot(before, asSets(at)).length === 0
    )
      continue;
    const dropped = [...before].some(([table, cols]) => {
      const kept = at.get(table);
      return cols.some((c) => !kept?.includes(c) && actual.get(table)?.has(c));
    });
    if (!dropped) return entry.tag;
  }
  return SQUASHED_LINE_TIP;
}

/** Whether the database is at the schema of a journal entry past the
 *  baseline, and provably not at the baseline's: it holds the entry's every
 *  table and column, none of what the entry lost since the baseline, and the
 *  two schemas differ. */
function isPastBaseline(
  journal: Journal,
  migrationsFolder: string,
  actual: Map<string, Set<string>>,
): boolean {
  const [baseline, ...later] = journal.entries;
  if (!baseline) return false;
  const base = snapshotColumns(migrationsFolder, baseline.idx);
  return later.some((entry) => {
    const at = snapshotColumns(migrationsFolder, entry.idx);
    if (missingFromSnapshot(at, actual).length > 0) return false;
    const lost = missingFromSnapshot(base, asSets(at));
    const gained = missingFromSnapshot(at, asSets(base));
    const stillMissing = new Set(missingFromSnapshot(base, actual));
    return (
      lost.length + gained.length > 0 && lost.every((m) => stillMissing.has(m))
    );
  });
}

/** Refuse a database a newer Ledgr upgraded: it records every entry of
 *  this journal plus a migration this journal doesn't have. A replay would
 *  rewrite its journal and the newer image would then fail on every start. */
function assertNotFromNewerRelease(
  journal: Journal,
  migrationsFolder: string,
  recordedHashes: Set<string>,
  crypto: typeof import("crypto"),
): void {
  const own = new Set<string>();
  for (const entry of journal.entries) {
    const h = fileHash(crypto, `${migrationsFolder}/${entry.tag}.sql`);
    if (h === null) continue;
    if (!recordedHashes.has(h)) return;
    own.add(h);
  }
  const unknown = [...recordedHashes].filter((h) => !own.has(h)).length;
  if (unknown === 0) return;
  throw new UpgradePathError(
    `This database was upgraded by a newer Ledgr: it records ${unknown} migration(s) this release doesn't have. Restore the pre-upgrade backup, or run the newer image. Nothing has been changed.`,
  );
}

/** Where an install is: no household tables; on this journal (or its record
 *  was lost past the baseline); or at the end of the line the baseline
 *  replaced, to be moved onto this journal. */
export type InstallState = "fresh" | "currentLine" | "squashedLine";

const VIA_LINE_TIP =
  "start Ledgr v0.11.3 once so it brings the database up to date, then start this release. Nothing has been changed.";

/**
 * Where an install is, by the migrations it recorded; anything else is
 * refused here, before any backup or change. The old line's record must be
 * complete: its last tags convert data, so a database short of them can hold
 * every table and column of the baseline. Shape decides only for a database
 * with nothing recorded, and only past the baseline (isPastBaseline).
 * v0.11.3 can't repair that one: it lacks tables v0.11.3 requires.
 */
export function installState(
  journal: Journal,
  migrationsFolder: string,
  recordedHashes: Set<string>,
  actual: Map<string, Set<string>>,
  crypto: typeof import("crypto"),
  { line, older }: SquashedLine,
): InstallState {
  if (!actual.has("people")) return "fresh";
  const onThisJournal = journal.entries.some((entry) => {
    const h = fileHash(crypto, `${migrationsFolder}/${entry.tag}.sql`);
    return h !== null && recordedHashes.has(h);
  });
  const lineHashes = Object.keys(line);
  const applied = lineHashes.filter((h) => recordedHashes.has(h));
  if (onThisJournal) {
    if (applied.length > 0)
      throw new UpgradePathError(
        "This database's migration record mixes this release with an older one, as when a backup is restored over a database that wasn't emptied. Restore the backup into an empty database. Nothing has been changed.",
      );
    assertNotFromNewerRelease(
      journal,
      migrationsFolder,
      recordedHashes,
      crypto,
    );
    return "currentLine";
  }
  const recorded = [...recordedHashes];
  if (
    recorded.length === 0 &&
    isPastBaseline(journal, migrationsFolder, actual)
  )
    return "currentLine";

  const unknown = recorded.length - applied.length;
  if (applied.length === lineHashes.length) {
    if (unknown === 0) return "squashedLine";
    throw new UpgradePathError(
      `This database records ${unknown} migration(s) no release this Ledgr knows has. Restore the pre-upgrade backup, or run the image that last used this database. Nothing has been changed.`,
    );
  }
  const inOrder = applied.every((h, i) => h === lineHashes[i]);
  const olderRelease = recorded.findLast((h) => Object.hasOwn(older, h));
  const schema =
    unknown === 0 && inOrder
      ? line[applied.at(-1) ?? ""]
      : olderRelease && older[olderRelease];
  if (schema)
    throw new UpgradePathError(
      `This database is from an older Ledgr (schema ${schema}). This release upgrades from v0.11.3 only: ${unknown > 0 ? "if v0.11.3 asks for an earlier release, start that one first. Then " : ""}${VIA_LINE_TIP}`,
    );
  if (unknown === 0)
    throw new UpgradePathError(
      `This database's migration record is incomplete, so this release can't tell which Ledgr last migrated it. To repair it, ${VIA_LINE_TIP}`,
    );
  throw new UpgradePathError(
    `This database records ${unknown} migration(s) this release doesn't know. If a newer Ledgr last used it, run that version. Otherwise, ${VIA_LINE_TIP}`,
  );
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
 * After a squash replay: every table, column and index of the snapshot of
 * `last`, the latest entry unless named. Indexes too because the replay
 * skips a unique violation — a CREATE UNIQUE INDEX over duplicate rows would
 * otherwise be skipped silently.
 */
function assertSchemaComplete(
  journal: Journal,
  migrationsFolder: string,
  actual: Map<string, Set<string>>,
  actualIndexes: Set<string>,
  step: "Squash replay" | "Migration",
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
      `${step} left the schema incomplete (missing ${missing.slice(0, 8).join(", ")}) — rolled back, nothing changed.`,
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
    assertSchemaComplete(
      journal,
      migrationsFolder,
      actual,
      actualIndexes,
      "Migration",
    );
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

async function pgRecordedHashes(
  client: import("pg").PoolClient,
): Promise<Set<string>> {
  const { rows } = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations') AS exists`,
  );
  if (!rows[0]?.exists) return new Set();
  const { rows: hashes } = await client.query<{ hash: string }>(
    "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id",
  );
  return new Set(hashes.map((r) => r.hash));
}

async function installStatePg(
  pool: import("pg").Pool,
  migrationsFolder: string,
): Promise<InstallState> {
  const client = await pool.connect();
  try {
    return installState(
      readJournal(migrationsFolder),
      migrationsFolder,
      await pgRecordedHashes(client),
      await pgColumns(client),
      nodeCrypto,
      SQUASHED_PG,
    );
  } finally {
    client.release();
  }
}

// "Already done" AND "already moved past" are both benign when replaying a
// migration whose hash isn't recorded against a database that may already be
// past it — which happens only in a squash replay. Anywhere else the same
// errors mean the migration didn't do its job, and skipping them recorded it
// as applied anyway. A migration that creates something that already exists
// (duplicate_*) is as expected as one that references a column/table a later
// migration already renamed or dropped (undefined_column/undefined_table).
const IGNORABLE_PG_CODES = new Set([
  "42701", // duplicate_column
  "42P07", // duplicate_table
  "42710", // duplicate_object (index, constraint, etc.)
  "42704", // undefined_object (DROP CONSTRAINT/INDEX on missing object)
  "23505", // unique_violation
  "42703", // undefined_column — already renamed/dropped by a later migration
  "42P01", // undefined_table — already renamed/dropped by a later migration
]);

/** Squash replay only: run one migration file's statements inside the
 *  caller's transaction, each under a savepoint so an ignorable error skips
 *  only that statement. The replay checks the whole schema afterwards. */
async function replayStatementsPg(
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
 *  the caller's transaction: pending loop and squash replay alike.
 *  `upgradeDay` is the run's one clock read. */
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

/**
 * Move a database onto this journal: one at the end of the squashed line
 * (installState), or one whose record doesn't match the journal (more rows
 * than entries, none recorded or no migration table but tables present, or
 * a recorded hash that differs). This:
 * 1. writes a pre-upgrade backup (always — none means stop),
 * 2. in ONE transaction: clears __drizzle_migrations, replays the journal,
 *    records each hash, and checks every table, column and index of the
 *    latest snapshot exists.
 * The replay skips "already done" errors (savepoints). From the squashed
 * line only the baseline is replayed so, then checked; the entries after it
 * are new to the database and apply strictly.
 * Any failure rolls the whole thing back and stops the migration — nothing
 * is half done, and the previous image still runs against the database.
 * After this, the pre-apply loop and Drizzle's migrate() are no-ops.
 */
async function handleSquashUpgrade(
  pool: import("pg").Pool,
  migrationsFolder: string,
  upgradeDay: Date,
  state: InstallState,
): Promise<SquashResult> {
  const client = await pool.connect();
  let backupPathBeforeFailure: string | null = null;
  try {
    const { rows: tableCheck } = await client.query(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations'
      ) AS exists`,
    );
    const actual = await pgColumns(client);
    if (!tableCheck[0]?.exists) {
      if (!actual.has("people"))
        return { backupPath: null, schemaVersion: null, wasSquash: false };
      // An install whose migration table was dropped: a cleared journal.
      await createPgMigrationsTable(client);
    }

    const recordedHashes = await pgRecordedHashes(client);
    const { rows: countRows } = await client.query(
      "SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations",
    );
    const appliedCount: number = countRows[0]?.count ?? 0;
    const journal = readJournal(migrationsFolder);
    const journalCount = journal.entries.length;
    const crypto = await import("crypto");

    // Besides the squashed line, three cases trigger a replay:
    //   1. The record and the tables disagree — none recorded with the
    //      household's tables present (a cleared journal), or some recorded
    //      without them (the tables were dropped, the record kept).
    //   2. appliedCount > journalCount — rows of no entry.
    //   3. Hash mismatch — as many rows as entries, but the first
    //      `appliedCount` entries' file hashes aren't all recorded (an
    //      edited unreleased migration). Entries beyond appliedCount are new
    //      and go through the normal pre-apply path.
    const fromSquashedLine = state === "squashedLine";
    const needsRecovery =
      fromSquashedLine ||
      (appliedCount === 0) !== (state === "fresh") ||
      appliedCount > journalCount ||
      (appliedCount > 0 &&
        journal.entries.slice(0, appliedCount).some((entry) => {
          const h = fileHash(crypto, `${migrationsFolder}/${entry.tag}.sql`);
          return h !== null && !recordedHashes.has(h);
        }));
    if (!needsRecovery)
      return { backupPath: null, schemaVersion: null, wasSquash: false };

    const schemaVersion = fromSquashedLine
      ? SQUASHED_LINE_TIP
      : schemaLabel(journal, migrationsFolder, recordedHashes, actual, crypto);
    log("info", "squash_upgrade_start", {
      appliedMigrations: appliedCount,
      journalMigrations: journalCount,
      schemaVersion,
    });

    // 1. Backup — never clear the journal without one.
    const backupPath = await writePreMigrationBackupPg(client, schemaVersion);
    backupPathBeforeFailure = backupPath;
    requireBackupOrAbort(backupPath);

    // 2. Clear, replay, record, check — all or nothing.
    await client.query("BEGIN");
    try {
      await client.query("DELETE FROM drizzle.__drizzle_migrations");
      for (const entry of journal.entries) {
        const sqlPath = path.resolve(`${migrationsFolder}/${entry.tag}.sql`);
        if (!fs.existsSync(sqlPath)) continue;
        const sql = fs.readFileSync(sqlPath, "utf-8");
        await convertPg(client, entry.tag, "beforeSql", upgradeDay);
        if (fromSquashedLine && entry.idx > 0)
          await applyStatementsPg(client, sql);
        else await replayStatementsPg(client, sql);
        if (fromSquashedLine && entry.idx === 0)
          assertSchemaComplete(
            journal,
            migrationsFolder,
            await pgColumns(client),
            await pgIndexes(client),
            "Squash replay",
            entry,
          );
        await convertPg(client, entry.tag, "afterSql", upgradeDay);
        await client.query(
          "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
          [
            crypto.createHash("sha256").update(sql).digest("hex"),
            String(entry.when),
          ],
        );
        log("info", "squash_migration_applied", { tag: entry.tag });
      }
      assertSchemaComplete(
        journal,
        migrationsFolder,
        await pgColumns(client),
        await pgIndexes(client),
        "Squash replay",
      );
      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    }

    log("info", "squash_upgrade_complete", {
      schemaVersion,
      removedEntries: appliedCount,
    });
    return { backupPath, schemaVersion, wasSquash: true };
  } catch (err) {
    log("error", "squash_upgrade_failed", {
      error: err instanceof Error ? err.message : String(err),
      ...(backupPathBeforeFailure
        ? {
            message: `Nothing was changed; a backup was written to ${backupPathBeforeFailure} before the failure.`,
            backupPath: backupPathBeforeFailure,
          }
        : {}),
    });
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Journal entries whose migration file hash isn't recorded yet, and the tag
 * of the last entry that is (the schema the database is at now — the
 * backup's schemaVersion, which restore transforms key on).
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
    // Refuse a database this release can't upgrade before anything else —
    // outside the squash, so nothing can swallow it.
    const state = await installStatePg(pool, "./drizzle");

    // Move a database from the squashed line, or with a record that doesn't
    // match, onto this journal. Backs up, then clears the record and replays
    // the journal in one transaction — so the pre-apply loop and Drizzle's
    // migrate() below become no-ops.
    const squash = await handleSquashUpgrade(
      pool,
      "./drizzle",
      upgradeDay,
      state,
    );
    let backupPath = squash.backupPath;

    // Apply pending migrations here, before Drizzle's migrate(): strictly, in
    // one transaction, with the schema checked before commit (below). Drizzle's
    // migrator commits each file on its own and checks nothing afterwards;
    // running first means migrate() below is always a no-op. Databases that
    // still carry pre-squash history went through the squash replay above.
    const journal = JSON.parse(
      fs.readFileSync(path.resolve("./drizzle/meta/_journal.json"), "utf-8"),
    );
    const preClient = await pool.connect();
    try {
      // Ensure drizzle schema + migrations table exist (migrate() normally does
      // this, but we need it before our pre-apply step).
      await createPgMigrationsTable(preClient);

      const { rows: recorded } = await preClient.query(
        "SELECT hash FROM drizzle.__drizzle_migrations",
      );
      const recordedHashes = new Set(
        recorded.map((r: { hash: string }) => r.hash),
      );
      const crypto = await import("crypto");

      // Back up before changing an existing install's schema — every
      // upgrade, not only squashes. Fresh installs (no app tables yet)
      // have nothing to lose. Refuse to migrate if no backup could be
      // written: the container then fails to start with the database
      // untouched, and the previous image still runs against it.
      const pending = pendingJournalEntries(
        journal,
        "./drizzle",
        recordedHashes,
        crypto,
      );
      if (pending.pendingTags.length > 0 && !backupPath) {
        const { rows: probe } = await preClient.query(
          `SELECT EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'people') AS exists`,
        );
        if (probe[0]?.exists) {
          log("info", "pre_migration_backup_start", {
            pending: pending.pendingTags,
            from: pending.lastAppliedTag,
          });
          backupPath = await writePreMigrationBackupPg(
            preClient,
            // The label restore transforms key on — never "unknown", which
            // the import path rejects.
            schemaLabel(
              journal,
              "./drizzle",
              recordedHashes,
              await pgColumns(preClient),
              crypto,
            ),
          );
          requireBackupOrAbort(backupPath);
        }
      }

      // Every pending migration in one transaction, strictly, then the
      // schema checked against the latest snapshot before commit: a failed
      // statement or a missing table/column rolls all of them back and
      // records nothing (the container then stops with the database as it
      // was).
      if (pending.pendingTags.length > 0) {
        await preClient.query("BEGIN");
        try {
          for (const entry of journal.entries) {
            const sqlPath = path.resolve(`./drizzle/${entry.tag}.sql`);
            if (!fs.existsSync(sqlPath)) continue;
            const sql = fs.readFileSync(sqlPath, "utf-8");
            const hash = crypto.createHash("sha256").update(sql).digest("hex");
            if (recordedHashes.has(hash)) continue;
            await convertPg(preClient, entry.tag, "beforeSql", upgradeDay);
            await applyStatementsPg(preClient, sql);
            await convertPg(preClient, entry.tag, "afterSql", upgradeDay);
            await preClient.query(
              "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
              [hash, String(entry.when)],
            );
            log("info", "migration_applied", { tag: entry.tag });
          }
          assertSchemaComplete(
            journal,
            "./drizzle",
            await pgColumns(preClient),
            await pgIndexes(preClient),
            "Migration",
          );
          await preClient.query("COMMIT");
        } catch (txErr) {
          await preClient.query("ROLLBACK").catch(() => {});
          throw txErr;
        }
      } else {
        // Nothing pending: still compare with the snapshot, but only report
        // — drift alone never blocks a start (see warnIfSchemaIncomplete).
        warnIfSchemaIncomplete(
          journal,
          "./drizzle",
          await pgColumns(preClient),
          await pgIndexes(preClient),
        );
      }
    } finally {
      preClient.release();
    }

    // Drizzle's own migrate() — always a no-op after the pre-apply
    // above, but retained as a safety net for any edge cases.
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

function sqliteRecordedHashes(sqlite: SqliteDb): Set<string> {
  const exists = sqlite
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'",
    )
    .get();
  if (!exists) return new Set();
  return new Set(
    (
      sqlite
        .prepare("SELECT hash FROM __drizzle_migrations ORDER BY rowid")
        .all() as { hash: string }[]
    ).map((r) => r.hash),
  );
}

/** Squash replay only: an error meaning the statement is already done (or
 *  already moved past), the SQLite twin of IGNORABLE_PG_CODES. */
const isIgnorableSqliteError = (err: unknown): boolean =>
  [
    "already exists",
    "duplicate column",
    "no such column",
    "no such table",
    "no such index",
  ].some((m) => ((err as Error).message ?? "").includes(m));

const sqliteColumnNames = (sqlite: SqliteDb, table: string): string[] =>
  (
    sqlite.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]
  ).map((c) => c.name);

/** What a replayed recreate of `table` at journal entry `idx` may drop and
 *  how a database before that entry looks: the columns its own entry drops,
 *  every column any snapshot of the journal gives the table, and the
 *  columns later entries add to it. */
export type RecreateShape = {
  tag: string;
  ownDrops: ReadonlySet<string>;
  known: ReadonlySet<string>;
  /** Per later entry, the columns its snapshot has beyond this entry's. */
  laterAdds: readonly ReadonlySet<string>[];
};

function recreateShape(
  journal: Journal,
  migrationsFolder: string,
  entry: { idx: number; tag: string },
  table: string,
): RecreateShape {
  const columnsAt = (idx: number) =>
    snapshotColumns(migrationsFolder, idx).get(table) ?? [];
  const own = new Set(columnsAt(entry.idx));
  return {
    tag: entry.tag,
    ownDrops: new Set(
      entry.idx > 0 ? columnsAt(entry.idx - 1).filter((c) => !own.has(c)) : [],
    ),
    known: new Set(journal.entries.flatMap((e) => columnsAt(e.idx))),
    laterAdds: journal.entries
      .filter((e) => e.idx > entry.idx)
      .map((e) => new Set(columnsAt(e.idx).filter((c) => !own.has(c)))),
  };
}

/** Squash replay only: a recreate skipped over a column no snapshot knows
 *  (a hand edit) on a database provably not past the entry (it still holds
 *  a column the entry drops, or holds no later entry's added columns, each
 *  later entry adding some) would record a change it never made, so the
 *  replay is refused. */
export function refuseUnknownColumnSkip(
  table: string,
  present: readonly string[],
  lost: readonly string[],
  shape: RecreateShape,
): string[] {
  const unknown = lost.filter((c) => !shape.known.has(c));
  if (unknown.length === 0) return unknown;
  const has = new Set(present);
  const beforeEntry =
    [...shape.ownDrops].some((c) => has.has(c)) ||
    (shape.laterAdds.length > 0 &&
      shape.laterAdds.every(
        (adds) => adds.size > 0 && [...adds].some((c) => !has.has(c)),
      ));
  if (beforeEntry)
    throw new UpgradePathError(
      `Table ${table} has column(s) no Ledgr release made (${unknown.join(", ")}), and this database is before ${shape.tag}, whose change to ${table} can't be applied over them. Remove the column(s) or restore a backup, then start again. Nothing has been changed.`,
    );
  return unknown;
}

/** Squash replay only: a table recreate runs as a unit under a savepoint
 *  and drops only the columns its own journal entry drops. It is skipped
 *  whole when a statement is already done or X has another column
 *  `__new_X` lacks (a warning when no snapshot knows that column); any
 *  other error, or refuseUnknownColumnSkip, stops the replay. */
function replayRecreateSqlite(
  sqlite: SqliteDb,
  table: string,
  statements: string[],
  shape: RecreateShape,
): void {
  sqlite.exec("SAVEPOINT replay_recreate");
  let skipped: string | null = null;
  let unknown: string[] = [];
  try {
    sqlite.exec(statements[0]!);
    const kept = new Set(sqliteColumnNames(sqlite, `__new_${table}`));
    const present = sqliteColumnNames(sqlite, table);
    const lost = present.filter((c) => !kept.has(c) && !shape.ownDrops.has(c));
    if (lost.length > 0) {
      unknown = refuseUnknownColumnSkip(table, present, lost, shape);
      skipped = `would drop ${lost.join(", ")}`;
    } else for (const stmt of statements.slice(1)) sqlite.exec(stmt);
  } catch (err) {
    if (!isIgnorableSqliteError(err)) throw err; // the replay rolls back
    skipped = (err as Error).message;
  }
  if (skipped !== null) {
    sqlite.exec("ROLLBACK TO SAVEPOINT replay_recreate");
    log(unknown.length > 0 ? "warn" : "info", "squash_recreate_skipped", {
      table,
      reason: skipped,
      ...(unknown.length > 0 ? { unknownColumns: unknown } : {}),
    });
  }
  sqlite.exec("RELEASE SAVEPOINT replay_recreate");
}

/** Squash replay only: run journal entry `idx`'s statements inside the
 *  caller's transaction, skipping what is already done; a table recreate
 *  replays as a unit (replayRecreateSqlite). The replay checks the whole
 *  schema afterwards. */
function replayStatementsSqlite(
  sqlite: SqliteDb,
  sql: string,
  journal: Journal,
  migrationsFolder: string,
  entry: { idx: number; tag: string },
): void {
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s: string) => s.replace(/^(\s*--[^\n]*\n)*/, "").trim())
    .filter(Boolean);
  for (let i = 0; i < statements.length; i++) {
    const table = /^CREATE TABLE `__new_([^`]+)`/.exec(statements[i]!)?.[1];
    const end = table
      ? statements.findIndex(
          (s, j) =>
            j > i &&
            s.startsWith(
              `ALTER TABLE \`__new_${table}\` RENAME TO \`${table}\``,
            ),
        )
      : -1;
    if (table && end > i) {
      replayRecreateSqlite(
        sqlite,
        table,
        statements.slice(i, end + 1),
        recreateShape(journal, migrationsFolder, entry, table),
      );
      i = end;
    } else
      try {
        sqlite.exec(statements[i]!);
      } catch (err) {
        if (!isIgnorableSqliteError(err)) throw err;
      }
  }
}

/** One SQLite migration transaction (pending or replay) with foreign keys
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

/**
 * SQLite twin of handleSquashUpgrade (see its docblock): same detection,
 * backup first (an exact VACUUM INTO copy), then clear + replay + record +
 * check in one transaction; any failure rolls back and stops.
 */
function handleSQLiteSquashUpgrade(
  sqlite: SqliteDb,
  migrationsFolder: string,
  upgradeDay: Date,
  state: InstallState,
): string | null {
  const tableExists = sqlite
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'",
    )
    .get();
  const actual = sqliteColumns(sqlite);
  if (!tableExists) {
    if (!actual.has("people")) return null;
    // An install whose migration table was dropped: a cleared journal.
    sqlite.exec(CREATE_SQLITE_MIGRATIONS_TABLE);
  }

  const recordedHashes = sqliteRecordedHashes(sqlite);
  const appliedCount = (
    sqlite.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get() as {
      n: number;
    }
  ).n;
  const journal = readJournal(migrationsFolder);
  const journalCount = journal.entries.length;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- dynamic require in SQLite dialect
  const crypto = require("crypto") as typeof import("crypto");

  // The same cases as handleSquashUpgrade.
  const fromSquashedLine = state === "squashedLine";
  const needsRecovery =
    fromSquashedLine ||
    (appliedCount === 0) !== (state === "fresh") ||
    appliedCount > journalCount ||
    (appliedCount > 0 &&
      journal.entries.slice(0, appliedCount).some((entry) => {
        const h = fileHash(crypto, `${migrationsFolder}/${entry.tag}.sql`);
        return h !== null && !recordedHashes.has(h);
      }));
  if (!needsRecovery) return null;

  const schemaVersion = fromSquashedLine
    ? SQUASHED_LINE_TIP
    : schemaLabel(journal, migrationsFolder, recordedHashes, actual, crypto);
  log("info", "sqlite_squash_upgrade_start", {
    appliedMigrations: appliedCount,
    journalMigrations: journalCount,
    schemaVersion,
  });

  // 1. Backup — never clear the journal without one.
  const backupPath = writePreMigrationBackupSqlite(sqlite);
  requireBackupOrAbort(backupPath);

  // 2. Clear, replay, record, check — all or nothing.
  try {
    sqliteMigrationTransaction(sqlite, () => {
      sqlite.prepare("DELETE FROM __drizzle_migrations").run();
      for (const entry of journal.entries) {
        const sqlPath = path.resolve(`${migrationsFolder}/${entry.tag}.sql`);
        if (!fs.existsSync(sqlPath)) continue;
        const sql = fs.readFileSync(sqlPath, "utf-8");
        convertSqlite(sqlite, entry.tag, "beforeSql", upgradeDay);
        if (fromSquashedLine && entry.idx > 0)
          applyStatementsSqlite(sqlite, sql);
        else
          replayStatementsSqlite(sqlite, sql, journal, migrationsFolder, entry);
        if (fromSquashedLine && entry.idx === 0)
          assertSchemaComplete(
            journal,
            migrationsFolder,
            sqliteColumns(sqlite),
            sqliteIndexes(sqlite),
            "Squash replay",
            entry,
          );
        convertSqlite(sqlite, entry.tag, "afterSql", upgradeDay);
        sqlite
          .prepare(
            "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
          )
          .run(
            crypto.createHash("sha256").update(sql).digest("hex"),
            String(entry.when),
          );
        log("info", "squash_migration_applied", { tag: entry.tag });
      }
      assertSchemaComplete(
        journal,
        migrationsFolder,
        sqliteColumns(sqlite),
        sqliteIndexes(sqlite),
        "Squash replay",
      );
    });
  } catch (err) {
    log("error", "squash_upgrade_failed", {
      error: err instanceof Error ? err.message : String(err),
      message: `Nothing was changed; a backup was written to ${backupPath} before the failure.`,
      backupPath,
    });
    throw err;
  }

  log("info", "sqlite_squash_upgrade_complete", { schemaVersion });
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

  // Refuse a database this release can't upgrade before anything else.
  const state = installState(
    readJournal("./drizzle-sqlite"),
    "./drizzle-sqlite",
    sqliteRecordedHashes(sqlite),
    sqliteColumns(sqlite),
    nodeCrypto,
    SQUASHED_SQLITE,
  );

  // The run's one clock read: the day every converter sees.
  const upgradeDay = writeStamp();

  // Handle squash upgrade before running Drizzle's migrate()
  let backupPath = handleSQLiteSquashUpgrade(
    sqlite,
    "./drizzle-sqlite",
    upgradeDay,
    state,
  );

  // Apply pending migrations strictly, as on PostgreSQL (see the pre-apply
  // there). Databases that still carry pre-squash history went through the
  // squash replay above.
  {
    const journal = JSON.parse(
      fs.readFileSync(
        path.resolve("./drizzle-sqlite/meta/_journal.json"),
        "utf-8",
      ),
    );
    sqlite.exec(CREATE_SQLITE_MIGRATIONS_TABLE);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const crypto = require("crypto") as typeof import("crypto");
    const appliedHashes = new Set(
      (
        sqlite.prepare("SELECT hash FROM __drizzle_migrations").all() as {
          hash: string;
        }[]
      ).map((r) => r.hash),
    );

    // Same rule as PostgreSQL: back up an existing install before changing
    // its schema, and don't migrate without a backup.
    const pending = pendingJournalEntries(
      journal,
      "./drizzle-sqlite",
      appliedHashes,
      crypto,
    );
    const hasAppTables = !!sqlite
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'people'",
      )
      .get();
    if (pending.pendingTags.length > 0 && !backupPath && hasAppTables) {
      log("info", "pre_migration_backup_start", {
        pending: pending.pendingTags,
        from: pending.lastAppliedTag,
        dialect: "sqlite",
      });
      backupPath = writePreMigrationBackupSqlite(sqlite);
      requireBackupOrAbort(backupPath);
    }

    // Same rule as PostgreSQL: every pending migration in one transaction,
    // strictly, with the schema checked before commit.
    if (pending.pendingTags.length > 0)
      sqliteMigrationTransaction(sqlite, () => {
        for (const entry of journal.entries) {
          const sqlPath = path.resolve(`./drizzle-sqlite/${entry.tag}.sql`);
          if (!fs.existsSync(sqlPath)) continue;
          const sql = fs.readFileSync(sqlPath, "utf-8");
          const hash = crypto.createHash("sha256").update(sql).digest("hex");
          if (appliedHashes.has(hash)) continue;
          convertSqlite(sqlite, entry.tag, "beforeSql", upgradeDay);
          applyStatementsSqlite(sqlite, sql);
          convertSqlite(sqlite, entry.tag, "afterSql", upgradeDay);
          sqlite
            .prepare(
              "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
            )
            .run(hash, String(entry.when));
          log("info", "migration_applied", {
            tag: entry.tag,
            dialect: "sqlite",
          });
        }
        assertSchemaComplete(
          journal,
          "./drizzle-sqlite",
          sqliteColumns(sqlite),
          sqliteIndexes(sqlite),
          "Migration",
        );
      });
    else
      warnIfSchemaIncomplete(
        journal,
        "./drizzle-sqlite",
        sqliteColumns(sqlite),
        sqliteIndexes(sqlite),
      );
  }

  // Drizzle's own migrate() — always a no-op after the pre-apply
  // above, but retained as a safety net.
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
