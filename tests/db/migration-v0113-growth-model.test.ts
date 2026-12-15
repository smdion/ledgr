/**
 * The growth-model tag through the real SQLite migrator: an install at the tag before it, saved
 * with the Custom preset, Custom rows and a differing Benchmarks mix, gives each profile its own
 * Custom rows and sets the Benchmarks mix aside; as a pending migration and in either squash
 * replay, twice over, and a later start writes nothing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { parsedJson } from "@/lib/db/migrate/converter-rows";
import { installSqliteBefore } from "./install-before";
import { customRows, mix, TAG } from "./growth-model-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const UPGRADE_DAY = new Date("2027-06-15T12:00:00Z");
const BENCHMARKS = mix([30, 0.6], [65, 0.4]);

describe("the growth-model tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-growth-model-"));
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

  /** An install migrated to just before the tag: two profiles, the Custom preset with rows and
   *  a Benchmarks mix. The shipped journal then has the tag pending. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const [id, name] of [
      [1, "Invented stocks"],
      [2, "Invented bonds"],
    ] as const)
      db.prepare(
        "INSERT INTO asset_class_params (id, name, mean_return, std_dev) VALUES (?, ?, '0.07', '0.15')",
      ).run(id, name);
    for (const name of ["Alex", "Sam"])
      db.prepare("INSERT INTO retirement_profiles (name) VALUES (?)").run(name);
    for (const r of customRows([30, 0.8], [65, 0.4]))
      db.prepare(
        "INSERT INTO glide_path_allocations (age, asset_class_id, allocation) VALUES (?, ?, ?)",
      ).run(r["age"], r["asset_class_id"], r["allocation"]);
    for (const [key, value] of [
      ["simulation_preset", "custom"],
      ["simulation_return_centre", "preset"],
      ["current_glide_path", BENCHMARKS],
    ] as const)
      db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(
        key,
        JSON.stringify(value),
      );
    db.close();
  }

  /** What the tag leaves: each profile's key and rows, the settings and the merge value. */
  function stored() {
    const db = open();
    const profiles = db
      .prepare("SELECT glide_path, growth FROM retirement_profiles ORDER BY id")
      .all();
    const own = db
      .prepare(
        "SELECT profile_id, count(*) AS n FROM retirement_profile_glide_paths GROUP BY profile_id ORDER BY profile_id",
      )
      .all();
    const allocations = db
      .prepare("SELECT count(*) AS n FROM glide_path_allocations")
      .get();
    const merge = db
      .prepare(
        "SELECT value FROM app_settings WHERE key = 'growth_model_merge'",
      )
      .get() as { value: string };
    const rates = db
      .prepare(
        "SELECT age, rate_of_return FROM return_rate_table WHERE age IN (0, 65) ORDER BY age",
      )
      .all();
    const rateCount = db
      .prepare("SELECT count(*) AS n FROM return_rate_table")
      .get();
    const retired = db
      .prepare(
        "SELECT key FROM app_settings WHERE key IN ('simulation_preset', 'simulation_return_centre', 'current_glide_path')",
      )
      .all();
    db.close();
    return {
      profiles,
      own,
      allocations,
      merge: parsedJson(merge.value),
      retired,
      rates,
      rateCount,
    };
  }

  const AFTER = {
    profiles: [
      { glide_path: "custom", growth: "table" },
      { glide_path: "custom", growth: "table" },
    ],
    own: [
      { profile_id: 1, n: 4 },
      { profile_id: 2, n: 4 },
    ],
    allocations: { n: 0 },
    // The empty table got Money Guy's rates: 10% from age 0, 5.5% from 65.
    rates: [
      { age: 0, rate_of_return: "0.100000" },
      { age: 65, rate_of_return: "0.055000" },
    ],
    rateCount: { n: 46 },
    merge: {
      setAside: [{ source: "benchmarks", readable: true, rows: BENCHMARKS }],
      notes: [{ kind: "centrePreset" }, { kind: "ratesFilled" }],
    },
    retired: [],
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(stored()).toEqual(AFTER);
    runSQLite();
    expect(stored()).toEqual(AFTER);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])(
    "a squash replay (%s) twice over keeps every profile as converted",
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
