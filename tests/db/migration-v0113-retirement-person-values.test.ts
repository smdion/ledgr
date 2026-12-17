/**
 * The retirement person-values tag through the real SQLite migrator: an
 * install at the tag before it gets a per-person row for each person in a
 * profile with a settings row; an empty start age there takes the household
 * row's, an empty Social Security amount the person's own settings row's
 * (never another person's); and the settings table loses the four copies;
 * as a pending migration and in either squash replay, twice over, and a
 * later start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import {
  ADDED,
  PEOPLE,
  PERSON_ROWS,
  PROFILES,
  SETTINGS,
  TAG,
} from "./retirement-person-values-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const num = (v: unknown) => (v == null ? null : Number(v));
const AFTER = {
  values: PERSON_ROWS.map((c) => ({
    ss: num(c.after.ss),
    start: c.after.start,
  })),
  added: ADDED.map((r) => ({ ...r, ss: num(r.ss) })),
  columns: [],
};

describe("the retirement person-values tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-person-values-"));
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
        "INSERT INTO retirement_settings (id, profile_id, person_id, retirement_age, end_age, return_after_retirement, annual_inflation, social_security_monthly, ss_start_age) VALUES (?, ?, ?, ?, ?, '0.05', '0.03', ?, ?)",
      ).run(s.id, s.profileId, s.personId, s.age, s.end, s.ss, s.start);
    for (const r of PERSON_ROWS)
      db.prepare(
        "INSERT INTO retirement_profile_people (id, profile_id, person_id, retirement_age, end_age, social_security_monthly, ss_start_age) VALUES (?, ?, ?, 60, 95, ?, ?)",
      ).run(r.id, r.profileId, r.personId, r.before.ss, r.before.start);
    db.close();
  }

  /** Each case's amount and start age, the added rows, and the settings columns. */
  const state = () => {
    const db = open();
    const rows = db
      .prepare(
        "SELECT id, profile_id AS profileId, person_id AS personId, retirement_age AS age, end_age AS end, social_security_monthly AS ss, ss_start_age AS start FROM retirement_profile_people ORDER BY profile_id, person_id",
      )
      .all() as {
      id: number;
      profileId: number;
      personId: number;
      age: number;
      end: number;
      ss: string | null;
      start: number | null;
    }[];
    const columns = (
      db.prepare("PRAGMA table_info(retirement_settings)").all() as {
        name: string;
      }[]
    )
      .map((c) => c.name)
      .filter((n) =>
        [
          "retirement_age",
          "end_age",
          "social_security_monthly",
          "ss_start_age",
        ].includes(n),
      );
    db.close();
    return {
      values: PERSON_ROWS.map((c) => {
        const row = rows.find((r) => r.id === c.id);
        return { ss: num(row?.ss), start: row?.start ?? null };
      }),
      added: rows
        .filter((r) => !PERSON_ROWS.some((c) => c.id === r.id))
        .map(({ id: _id, ...r }) => ({ ...r, ss: num(r.ss) })),
      columns,
    };
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(state()).toEqual(AFTER);
    runSQLite();
    expect(state()).toEqual(AFTER);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over keeps every value", (_, damage) => {
    installBefore();
    runSQLite();
    for (let run = 0; run < 2; run++) {
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(state()).toEqual(AFTER);
    }
  });
});
