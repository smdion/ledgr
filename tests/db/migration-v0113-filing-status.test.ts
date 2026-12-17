/**
 * The filing-status tag through the real SQLite migrator: an install at the tag before it with
 * no saved return status gets its W-4 box as one and the marker to confirm it; as a pending
 * migration and in either squash replay, twice over, and a later start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import { MARKER_KEY, TAG, UPGRADE_DAY } from "./filing-status-cases";
import { complete } from "./salary-entries-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const AFTER = [
  { key: "tax_filing_status", value: '"HOH"' },
  { key: MARKER_KEY, value: '"fromW4"' },
];

describe("the filing-status tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-filing-status-"));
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
    vi.useRealTimers();
    process.chdir(REPO);
    process.env = { ...env };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** An install migrated to just before the tag: one person, one job whose
   *  active Salary Profile entry ticks the HOH box, no saved status. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    db.prepare(
      "INSERT INTO people (id, name, date_of_birth, is_primary_user) VALUES (1, 'Invented', '1980-01-01', 1)",
    ).run();
    db.prepare(
      "INSERT INTO jobs (id, person_id, employer_name, start_date, is_speculative) VALUES (1, 1, 'Invented employer', '2020-01-01', 0)",
    ).run();
    // Past the install's own profile, and made active over its setting.
    db.prepare(
      "INSERT INTO salary_profiles (id, name, salaries) VALUES (901, 'Invented', ?)",
    ).run(JSON.stringify({ "1": complete({ w4FilingStatus: "HOH" }) }));
    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run("active_salary_profile_id", "901");
    db.close();
  }

  /** The settings the tag writes, as stored. */
  const written = () => {
    const db = open();
    const rows = db
      .prepare(
        "SELECT key, value FROM app_settings WHERE key IN (?, ?) ORDER BY key",
      )
      .all("tax_filing_status", MARKER_KEY);
    db.close();
    return rows;
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(written()).toEqual(AFTER);
    runSQLite();
    expect(written()).toEqual(AFTER);
  });

  it("a fresh install gets the marker alone", () => {
    runSQLite();
    expect(written()).toEqual([{ key: MARKER_KEY, value: '"settled"' }]);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])(
    "a squash replay (%s) twice over keeps the status and the marker",
    (_, damage) => {
      installBefore();
      runSQLite();
      for (let run = 0; run < 2; run++) {
        // A later year, when the job could have ended, and a new backup file name each run.
        vi.setSystemTime(new Date(`2028-06-15T12:0${run}:00Z`));
        const db = open();
        db.exec(damage);
        db.prepare("UPDATE jobs SET end_date = '2027-12-31'").run();
        db.close();
        runSQLite();
        expect(written()).toEqual(AFTER);
      }
    },
  );
});
