/**
 * The one-active-budget-profile tag through the real SQLite migrator: an install at the tag
 * before it, with three budget profiles marked active, keeps the lowest id active and marks the
 * others inactive before the unique index goes on; as a pending migration and in either squash
 * replay, twice over. Every budget item stays on its profile, and a second active row is refused.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import {
  ACTIVE_AFTER,
  ITEMS,
  PROFILES,
  TAG,
} from "./one-active-budget-profile-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const UPGRADE_DAY = new Date("2027-06-15T12:00:00Z");

describe("the one-active-budget-profile tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-one-active-"));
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

  /** An install migrated to just before the tag, holding the invented
   *  profiles and items; the journal is then the shipped one. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const [id, name, before] of PROFILES)
      db.prepare(
        "INSERT INTO budget_profiles (id, name, column_labels, is_active) VALUES (?, ?, ?, ?)",
      ).run(id, name, '["Standard"]', before ? 1 : 0);
    for (const [id, profileId, amount] of ITEMS)
      db.prepare(
        "INSERT INTO budget_items (id, profile_id, category, subcategory, amounts) VALUES (?, ?, ?, ?, ?)",
      ).run(id, profileId, "Invented", "Invented line", `[${amount}]`);
    db.close();
  }

  /** Each profile's active flag by id, and each item's profile. */
  const stored = () => {
    const db = open();
    const profiles = db
      .prepare("SELECT id, is_active FROM budget_profiles")
      .all() as { id: number; is_active: number }[];
    const items = db
      .prepare("SELECT id, profile_id FROM budget_items ORDER BY id")
      .all() as { id: number; profile_id: number }[];
    db.close();
    return {
      active: Object.fromEntries(
        profiles.map((p) => [p.id, p.is_active === 1]),
      ),
      items: items.map((i) => [i.id, i.profile_id]),
    };
  };
  const AFTER = {
    active: ACTIVE_AFTER,
    items: ITEMS.map(([id, profileId]) => [id, profileId]),
  };

  it("repairs as a pending migration, a later start writes nothing, and a second active row is refused", () => {
    installBefore();
    runSQLite();
    expect(stored()).toEqual(AFTER);
    runSQLite();
    expect(stored()).toEqual(AFTER);
    const db = open();
    expect(() =>
      db.prepare("UPDATE budget_profiles SET is_active = 1 WHERE id = 4").run(),
    ).toThrow(/UNIQUE/);
    db.close();
  });

  it("a flag stored as text is kept as 1 when it is the lowest id, so every read sees it", () => {
    installSqliteBefore(dir, TAG);
    const db = open();
    const insert = db.prepare(
      "INSERT INTO budget_profiles (id, name, column_labels, is_active) VALUES (?, ?, ?, ?)",
    );
    insert.run(2, "Invented text", '["Standard"]', "true");
    insert.run(5, "Invented one", '["Standard"]', 1);
    db.close();
    runSQLite();
    const after = open();
    const read = after
      .prepare("SELECT id FROM budget_profiles WHERE is_active = 1")
      .all();
    after.close();
    expect(read).toEqual([{ id: 2 }]);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])(
    "a squash replay (%s) twice over keeps one profile active",
    (_, damage) => {
      installBefore();
      runSQLite();
      for (let run = 0; run < 2; run++) {
        // A new backup file name each run.
        vi.setSystemTime(new Date(`2028-06-15T12:0${run}:00Z`));
        const db = open();
        db.exec(damage);
        db.close();
        runSQLite();
        expect(stored()).toEqual(AFTER);
      }
    },
  );
});
