/** The v0.11.4 squash on SQLite, through the real migrator (v0114-squash-cases.ts). */
import { afterAll, describe } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { migrateSqliteSchema } from "../../db-migrate";
import { SQUASHED_SQLITE } from "@/lib/db/migrate/squashed-lines";
import { squashCases } from "./v0114-squash-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const env = { ...process.env };
let dir: string | undefined;

const cleanUp = () => {
  process.chdir(REPO);
  process.env = { ...env };
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = undefined;
};

function open<T>(read: (db: Database.Database) => T): T {
  const db = new Database(process.env.SQLITE_PATH!);
  // A test drops tables in any order.
  db.pragma("foreign_keys = OFF");
  try {
    return read(db);
  } finally {
    db.close();
  }
}

// Each test runs the real migrator in this process; on a busy runner that
// takes well past vitest's 15 s.
describe("the v0.11.4 squash (SQLite)", () => {
  afterAll(cleanUp);
  squashCases({
    folder: FOLDER,
    migrationsTable: "__drizzle_migrations",
    squashed: SQUASHED_SQLITE,
    reset: async () => {
      cleanUp();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-v0114-squash-"));
      fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
        recursive: true,
      });
      process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
      process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
      delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
      process.chdir(dir);
    },
    exec: async (sql) => open((db) => void db.exec(sql)),
    rows: async (sql) =>
      open((db) => db.prepare(sql).all() as Record<string, unknown>[]),
    columns: async () =>
      open((db) => {
        const columns = new Map<string, string[]>();
        for (const { t, c } of db
          .prepare(
            "SELECT m.name AS t, p.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%'",
          )
          .all() as { t: string; c: string }[])
          columns.set(t, [...(columns.get(t) ?? []), c]);
        return columns;
      }),
    indexes: async () =>
      open((db) =>
        (
          db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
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
