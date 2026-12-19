/**
 * The first-admin latch tag through the real SQLite migrator: an install at the tag before it
 * that has a person and no `onboarding_completed` gets it true, so deleting the last person
 * leaves `settings.createLocalAdmin` closed; a set flag stays. As a pending migration and in
 * either squash replay, twice over, and a later start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { onboardingClosesGate } from "@/lib/db/onboarding-gate";
import { installSqliteBefore } from "./install-before";
import { CASES, TAG, UNSET, type LatchCase } from "./first-admin-latch-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const UPGRADE_DAY = new Date("2027-06-15T12:00:00Z");

describe("the first-admin latch tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-admin-latch-"));
    fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
      recursive: true,
    });
    for (const data of ["tax-data", "reference-data"])
      fs.symlinkSync(path.join(REPO, data), path.join(dir, data));
    process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
    process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
    delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
    vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
    process.chdir(dir);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    process.chdir(REPO);
    process.env = { ...env };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** An install migrated to just before the tag, holding the case's rows;
   *  the journal is then the shipped one, so the tag is pending. */
  function installBefore(c: LatchCase) {
    installSqliteBefore(dir, TAG);
    const db = open();
    if (c.person)
      db.prepare(
        "INSERT INTO people (name, date_of_birth) VALUES ('Invented Saver', '1980-06-15')",
      ).run();
    if (c.before !== null)
      db.prepare(
        "INSERT INTO app_settings (key, value) VALUES ('onboarding_completed', ?)",
      ).run(c.before);
    db.close();
  }

  /** The stored flag's JSON text, or null for no row. */
  const flag = () => {
    const db = open();
    const row = db
      .prepare(
        "SELECT value FROM app_settings WHERE key = 'onboarding_completed'",
      )
      .get() as { value: string } | undefined;
    db.close();
    return row?.value ?? null;
  };

  it.each(CASES)(
    "$name: as a pending migration, and a later start writes nothing",
    (c) => {
      installBefore(c);
      runSQLite();
      expect(flag()).toBe(c.after);
      runSQLite();
      expect(flag()).toBe(c.after);
    },
  );

  it("with a person and no flag, deleting every person after the upgrade keeps createLocalAdmin closed", () => {
    installBefore(UNSET);
    runSQLite();
    const db = open();
    db.exec("DELETE FROM people");
    const count = (table: string) =>
      (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number })
        .n;
    expect(count("local_admins")).toBe(0);
    const people = count("people") > 0;
    db.close();
    // firstRunState's rule with no local admin: the stored flag, else people.
    const stored = flag();
    const value: unknown = stored === null ? null : JSON.parse(stored);
    const read = typeof value === "boolean" ? value : null;
    expect(onboardingClosesGate(read, people)).toBe(true);
  });

  const HASH =
    "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)";
  const CLEARED = "DELETE FROM __drizzle_migrations";
  it.each([
    ["a recorded hash that no longer matches", HASH, UNSET],
    ["a cleared journal", CLEARED, UNSET],
    ["a recorded hash that no longer matches", HASH, CASES[2]!],
    ["a cleared journal", CLEARED, CASES[2]!],
  ])(
    "a squash replay (%s) twice over keeps the flag (row %#)",
    (_, damage, c) => {
      installBefore(c);
      runSQLite();
      for (let run = 0; run < 2; run++) {
        // A new backup file name each run.
        vi.setSystemTime(new Date(`2028-06-15T12:0${run}:00Z`));
        const db = open();
        db.exec(damage);
        db.close();
        runSQLite();
        expect(flag()).toBe(c.after);
      }
    },
  );
});
