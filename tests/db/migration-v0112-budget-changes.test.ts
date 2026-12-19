/**
 * The budget changes tag through the real SQLite migrator: an install at the
 * tag before it gets each year's per-person budget change on every
 * Retirement Profile, then tag 0038 drops the per-person table and the
 * marker; as a pending migration and in either squash replay, twice over,
 * and a later start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import { AFTER, OLD_ROWS, PEOPLE, PROFILES, TAG } from "./budget-changes-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
/** Copied, then tag 0038 drops the old table and the marker. */
const EXPECTED = { changes: AFTER, leftover: 0 };

describe("the budget changes tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-changes-"));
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

  /** An install migrated to just before the tag, holding the invented
   *  rows; the journal is then the shipped one, so the tag is pending. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const p of PEOPLE)
      db.prepare(
        "INSERT INTO people (id, name, date_of_birth, is_primary_user) VALUES (?, ?, '1980-01-01', ?)",
      ).run(p.id, p.name, p.is_primary_user ? 1 : 0);
    for (const p of PROFILES)
      db.prepare(
        "INSERT INTO retirement_profiles (id, name) VALUES (?, ?)",
      ).run(p.id, p.name);
    for (const r of OLD_ROWS)
      db.prepare(
        "INSERT INTO retirement_budget_overrides (id, person_id, projection_year, override_monthly_budget, notes) VALUES (?, ?, ?, ?, ?)",
      ).run(
        r.id,
        r.person_id,
        r.projection_year,
        r.override_monthly_budget,
        r.notes,
      );
    db.close();
  }

  /** The copied changes, and how many of the old table and marker are left. */
  const state = () => {
    const db = open();
    const rows = db
      .prepare(
        "SELECT profile_id AS profileId, projection_year AS year, override_monthly_budget AS monthly, notes FROM retirement_budget_changes ORDER BY profile_id, projection_year",
      )
      .all() as {
      profileId: number;
      year: number;
      monthly: string | number;
      notes: string | null;
    }[];
    const leftover = (
      db
        .prepare(
          "SELECT (SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'retirement_budget_overrides') + (SELECT count(*) FROM app_settings WHERE key = 'retirement_budget_changes_copied') AS n",
        )
        .get() as { n: number }
    ).n;
    db.close();
    return {
      changes: rows.map((r) => ({ ...r, monthly: Number(r.monthly) })),
      leftover,
    };
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(state()).toEqual(EXPECTED);
    runSQLite();
    expect(state()).toEqual(EXPECTED);
  });

  it("a squash replay after every change was deleted copies nothing again", () => {
    installBefore();
    runSQLite();
    const db = open();
    db.exec("DELETE FROM retirement_budget_changes");
    db.exec("DELETE FROM __drizzle_migrations");
    db.close();
    runSQLite();
    expect(state()).toEqual({ changes: [], leftover: 0 });
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over copies nothing again", (_, damage) => {
    installBefore();
    runSQLite();
    for (let run = 0; run < 2; run++) {
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(state()).toEqual(EXPECTED);
    }
  });
});
