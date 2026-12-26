/**
 * A fresh install on SQLite: the real migrator runs once on an empty temp
 * file and each case gets its own copy, then goes through the app's
 * procedures as a first run does (the cases are in ./fresh-install-cases,
 * shared with PostgreSQL). Not createTestDb: its template applies the tax
 * data directly, which isn't what an install runs.
 */
import "./setup-mocks";
import { describe, afterAll } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { sqliteAppDb } from "../helpers/db-harness";
import { createCallerFactory } from "@/server/trpc";
import { appRouter } from "@/server/routers";
import { freshInstallCases, runMigrator } from "./fresh-install-cases";

const dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-fresh-install-"));
const open: InstanceType<typeof Database>[] = [];
const callerFactory = createCallerFactory(appRouter);

afterAll(() => {
  for (const sqlite of open) sqlite.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The migrator runs once, on an empty file; each case gets its own copy. */
let migrated: string | undefined;
function migratedTemplate(): string {
  if (migrated) return migrated;
  const template = path.join(dir, "migrated-template.db");
  runMigrator({
    SQLITE_PATH: template,
    DATABASE_URL: "",
    LEDGR_BACKUP_DIR: path.join(dir, "backups"),
  });
  return (migrated = template);
}

describe("fresh install (SQLite)", () => {
  freshInstallCases(async () => {
    const dbPath = path.join(dir, `ledgr-${open.length}.db`);
    fs.copyFileSync(migratedTemplate(), dbPath);
    const sqlite = new Database(dbPath);
    open.push(sqlite);
    const { rawDb } = sqliteAppDb(sqlite);
    return {
      caller: (session) =>
        callerFactory({ db: rawDb, session, source: { kind: "household" } }),
      count: async (table) =>
        (
          sqlite.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as {
            n: number;
          }
        ).n,
    };
  });
});
