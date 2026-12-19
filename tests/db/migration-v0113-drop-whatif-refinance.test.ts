/**
 * The what-if refinance tag through the real SQLite migrator: an install at the tag before it,
 * holding one saved what-if with a refinance rate and term, loses the two columns and keeps the
 * row; as a pending migration and in either squash replay, twice over.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import {
  DROPPED_COLUMNS,
  KEPT_COLUMNS,
  KEPT_ROW,
  TABLE,
  TAG,
  insertWhatIf,
} from "./drop-whatif-refinance-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";

describe("the what-if refinance tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-whatif-"));
    fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
      recursive: true,
    });
    for (const data of ["tax-data", "reference-data"])
      fs.symlinkSync(path.join(REPO, data), path.join(dir, data));
    process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
    process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
    delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(REPO);
    process.env = { ...env };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** An install migrated to just before the tag, holding the invented what-if;
   *  the journal is then the shipped one, so the tag is pending. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    const s = insertWhatIf("sqlite");
    db.prepare(s.sql).run(...s.params);
    db.close();
  }

  /** The table's columns and its rows. */
  const state = () => {
    const db = open();
    const columns = (
      db.prepare(`PRAGMA table_info(${TABLE})`).all() as { name: string }[]
    ).map((c) => c.name);
    const rows = db
      .prepare(`SELECT ${KEPT_COLUMNS.join(", ")} FROM ${TABLE} ORDER BY id`)
      .all();
    db.close();
    return { columns, rows };
  };
  const expected = { columns: KEPT_COLUMNS, rows: [KEPT_ROW] };

  it("the install before the tag holds the refinance columns", () => {
    installBefore();
    expect(state().columns).toEqual(
      expect.arrayContaining([...KEPT_COLUMNS, ...DROPPED_COLUMNS]),
    );
  });

  it("drops as a pending migration, and a later start changes nothing", () => {
    installBefore();
    runSQLite();
    expect(state()).toEqual(expected);
    runSQLite();
    expect(state()).toEqual(expected);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over keeps the drop", (_, damage) => {
    installBefore();
    runSQLite();
    for (let run = 0; run < 2; run++) {
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(state()).toEqual(expected);
    }
  });
});
