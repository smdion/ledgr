/** Which SQLite databases this version opens (bridge-upgrade-cases.ts). */
import { afterAll, describe } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import { migrateSqliteSchema } from "../../db-migrate";
import { BRIDGE_SQLITE } from "@/lib/db/migrate/bridge-line";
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
    tables: async () =>
      open((db) =>
        (
          db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations' ORDER BY name",
            )
            .all() as { name: string }[]
        ).map((r) => r.name),
      ),
    migrate: async () => migrateSqliteSchema(),
    backups: () =>
      fs.existsSync(process.env.LEDGR_BACKUP_DIR!)
        ? fs.readdirSync(process.env.LEDGR_BACKUP_DIR!)
        : [],
  });
}, 120_000);
