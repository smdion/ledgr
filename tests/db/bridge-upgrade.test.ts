/** Which SQLite databases this version opens (bridge-upgrade-cases.ts). */
import { afterAll, describe } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { migrateSqliteSchema } from "../../db-migrate";
import { BRIDGE_SQLITE, BRIDGE_TAG } from "@/lib/db/migrate/bridge-line";
import { openMigratorDir, type MigratorDir } from "../helpers/migrator-dir";
import { bridgeSqliteFile } from "./bridge-database";
import { bridgeUpgradeCases } from "./bridge-upgrade-cases";

const bridgeFile = bridgeSqliteFile();
let migrator: MigratorDir | undefined;

function open<T>(read: (db: Database.Database) => T): T {
  const db = new Database(process.env.SQLITE_PATH!);
  try {
    return read(db);
  } finally {
    db.close();
  }
}

const tablesOf = (db: Database.Database) =>
  (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations' ORDER BY name",
      )
      .all() as { name: string }[]
  ).map((r) => r.name);

/** One line per row of a table's pragma, without `positions`: the order a
 *  column or a key was added in. */
const lines = (
  db: Database.Database,
  table: string,
  pragma: string,
  positions: readonly string[],
) =>
  (db.pragma(`${pragma}("${table}")`) as Record<string, unknown>[]).map(
    (row) =>
      `${table} ${JSON.stringify(
        Object.entries(row).filter(([key]) => !positions.includes(key)),
      )}`,
  );

const backups = () =>
  fs.existsSync(process.env.LEDGR_BACKUP_DIR!)
    ? fs.readdirSync(process.env.LEDGR_BACKUP_DIR!)
    : [];

// Each test runs the real migrator in this process; on a busy runner that
// takes well past vitest's 15 s.
describe("the upgrade from v0.12.8 (SQLite)", () => {
  afterAll(() => migrator?.close());
  bridgeUpgradeCases({
    migrationsTable: "__drizzle_migrations",
    bridge: BRIDGE_SQLITE,
    reset: async () => {
      migrator?.close();
      migrator = openMigratorDir("ledgr-bridge-", "shipped");
    },
    buildBridge: async () =>
      fs.writeFileSync(process.env.SQLITE_PATH!, bridgeFile),
    exec: async (sql) => open((db) => void db.exec(sql)),
    rows: async (sql) =>
      open((db) => db.prepare(sql).all() as Record<string, unknown>[]),
    tables: async () => open(tablesOf),
    migrate: async () => migrateSqliteSchema(),
    schema: async () =>
      open((db) =>
        tablesOf(db)
          .flatMap((t) => [
            ...lines(db, t, "table_info", ["cid"]),
            ...lines(db, t, "foreign_key_list", ["id"]),
          ])
          .concat(
            (
              db
                .prepare(
                  "SELECT sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL",
                )
                .all() as { sql: string }[]
            ).map((r) => r.sql),
          )
          .sort(),
      ),
    empty: async (kept) =>
      open((db) => {
        db.pragma("foreign_keys = OFF");
        for (const t of tablesOf(db).filter((name) => !kept.includes(name)))
          db.exec(`DELETE FROM "${t}"`);
      }),
    backups,
    clearBackups: () => {
      for (const file of backups())
        fs.unlinkSync(path.join(process.env.LEDGR_BACKUP_DIR!, file));
    },
    // An exact copy of the database: its label is its newest migration's.
    backupLabel: (file) => {
      const copy = new Database(
        path.join(process.env.LEDGR_BACKUP_DIR!, file),
        { readonly: true },
      );
      const recorded = copy
        .prepare("SELECT hash FROM __drizzle_migrations")
        .all()
        .map((r) => String((r as { hash: unknown }).hash));
      copy.close();
      return recorded.length === BRIDGE_SQLITE.size &&
        recorded.every((h) => BRIDGE_SQLITE.has(h))
        ? BRIDGE_TAG
        : `${recorded.length} migrations`;
    },
  });
}, 120_000);
