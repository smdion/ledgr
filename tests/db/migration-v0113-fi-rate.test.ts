/**
 * The FI rate tag through the real SQLite migrator: each Retirement Profile's
 * FI rate takes its household settings row's Initial Withdrawal Rate; as a
 * pending migration and in either squash replay, twice over, and a later
 * start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import {
  AFTER,
  PEOPLE,
  PROFILES,
  SETTINGS,
  SETTINGS_COLUMNS,
  SETTINGS_VALUES,
  TAG,
} from "./fi-rate-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";

describe("the FI rate tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-fi-rate-"));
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
      ).run(p.id, p.name, p.primary ? 1 : 0);
    for (const p of PROFILES)
      db.prepare(
        "INSERT INTO retirement_profiles (id, name) VALUES (?, ?)",
      ).run(p.id, p.name);
    for (const s of SETTINGS)
      db.prepare(
        `INSERT INTO retirement_settings (id, profile_id, person_id, withdrawal_rate, ${SETTINGS_COLUMNS}) VALUES (?, ?, ?, ?, ${SETTINGS_VALUES})`,
      ).run(s.id, s.profileId, s.personId, s.withdrawalRate);
    db.close();
  }

  const rates = () => {
    const db = open();
    const rows = db
      .prepare("SELECT fi_rate AS rate FROM retirement_profiles ORDER BY id")
      .all() as { rate: string | null }[];
    db.close();
    return rows.map((r) => (r.rate == null ? null : Number(r.rate)));
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(rates()).toEqual(AFTER);
    runSQLite();
    expect(rates()).toEqual(AFTER);
  });

  it("keeps a rate set after the upgrade through a later start", () => {
    installBefore();
    runSQLite();
    const db = open();
    db.prepare(
      "UPDATE retirement_profiles SET fi_rate = '0.03' WHERE id = 1",
    ).run();
    db.close();
    runSQLite();
    expect(rates()).toEqual([0.03, ...AFTER.slice(1)]);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over keeps the FI rates", (_, damage) => {
    installBefore();
    runSQLite();
    for (let run = 0; run < 2; run++) {
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(rates()).toEqual(AFTER);
    }
  });
});
