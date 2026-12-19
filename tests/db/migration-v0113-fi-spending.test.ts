/**
 * The FI target spending tag through the real SQLite migrator: an install at
 * the tag before it gets the columns, with every saved profile on Today's
 * Budget and every finalized year's FI target and its spending empty, as a
 * pending migration and in either squash replay, twice over; a choice and a
 * year's record saved since stay through every replay; a profile inserted
 * without the column is on Today's Budget.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const TAG = "0046_v0113_fi_spending";
/** Invented profiles and finalized years. */
const PROFILE_IDS = [61, 62];
const YEARS = ["2023-12-31", "2024-12-31"];

type Profile = { id: number; spending: string };
type Year = { date: string; target: string | null; spending: string | null };

describe("the FI target spending tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => {
    const db = new Database(process.env.SQLITE_PATH!);
    db.pragma("foreign_keys = ON");
    return db;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-fi-spending-"));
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

  /** An install migrated to just before the tag, holding two profiles and
   *  two finalized years; the journal is then the shipped one. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const id of PROFILE_IDS)
      db.prepare(
        "INSERT INTO retirement_profiles (id, name) VALUES (?, ?)",
      ).run(id, `Invented ${id}`);
    for (const date of YEARS)
      db.prepare(
        "INSERT INTO net_worth_annual (year_end_date, portfolio_by_tax_location) VALUES (?, '{}')",
      ).run(date);
    db.close();
  }

  const run = (statement: string) => {
    const db = open();
    db.exec(statement);
    db.close();
  };

  const profiles = () => {
    const db = open();
    const got = db
      .prepare(
        "SELECT id, fi_spending AS spending FROM retirement_profiles WHERE id IN (61, 62, 63) ORDER BY id",
      )
      .all() as Profile[];
    db.close();
    return got;
  };
  const years = () => {
    const db = open();
    const got = db
      .prepare(
        "SELECT year_end_date AS date, fi_target AS target, fi_spending AS spending FROM net_worth_annual ORDER BY year_end_date",
      )
      .all() as Year[];
    db.close();
    return got;
  };
  const DEFAULTED: Profile[] = PROFILE_IDS.map((id) => ({
    id,
    spending: "todays_budget",
  }));
  const EMPTY: Year[] = YEARS.map((date) => ({
    date,
    target: null,
    spending: null,
  }));

  it("adds the columns with every profile on Today's Budget and every year empty, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(profiles()).toEqual(DEFAULTED);
    expect(years()).toEqual(EMPTY);
    runSQLite();
    expect(profiles()).toEqual(DEFAULTED);
    expect(years()).toEqual(EMPTY);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])(
    "a squash replay (%s) twice over keeps a saved choice and a year's record",
    (_, damage) => {
      installBefore();
      runSQLite();
      run(
        "UPDATE retirement_profiles SET fi_spending = 'retirement_budget' WHERE id = 62",
      );
      run(
        "UPDATE net_worth_annual SET fi_target = '1500000.00', fi_spending = 'retirement_budget' WHERE year_end_date = '2024-12-31'",
      );
      for (let replay = 0; replay < 2; replay++) {
        run(damage);
        runSQLite();
        expect(profiles()).toEqual([
          { id: 61, spending: "todays_budget" },
          { id: 62, spending: "retirement_budget" },
        ]);
        expect(years()).toEqual([
          EMPTY[0],
          {
            date: "2024-12-31",
            target: "1500000.00",
            spending: "retirement_budget",
          },
        ]);
      }
    },
  );

  it("a profile inserted without the column is on Today's Budget", () => {
    installBefore();
    runSQLite();
    run(
      "INSERT INTO retirement_profiles (id, name) VALUES (63, 'Invented 63')",
    );
    expect(profiles()).toEqual([
      ...DEFAULTED,
      { id: 63, spending: "todays_budget" },
    ]);
  });
});
