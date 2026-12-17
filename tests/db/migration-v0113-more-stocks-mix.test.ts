/**
 * The More stocks mix tag through the real SQLite migrator: an install at the tag before it
 * whose More stocks rows still hold the old shipped mix takes the shipped file's rows, and one
 * whose household changed them keeps them; as a pending migration and in either squash replay,
 * twice over.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import {
  EDITED,
  OLD_MIX,
  presetTables,
  shippedMix,
  storedMix,
  TAG,
  withoutZeros,
  type Mix,
} from "./more-stocks-mix-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const UPGRADE_DAY = new Date("2027-06-15T12:00:00Z");

describe("the More stocks mix tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-more-stocks-"));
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

  /** An install migrated to just before the tag, its preset tables holding More stocks as
   *  `more` and Balanced as shipped; the journal is then the shipped one. */
  function installBefore(more: Mix) {
    installSqliteBefore(dir, TAG);
    const tables = presetTables(more);
    const db = open();
    for (const c of tables["asset_class_params"]!)
      db.prepare(
        "INSERT INTO asset_class_params (id, name, mean_return, std_dev) VALUES (?, ?, '0.050000', '0.100000')",
      ).run(c["id"], c["name"]);
    for (const p of tables["mc_presets"]!)
      db.prepare(
        "INSERT INTO mc_presets (id, key, label, description) VALUES (?, ?, ?, '')",
      ).run(p["id"], p["key"], p["key"]);
    for (const r of tables["mc_preset_glide_paths"]!)
      db.prepare(
        "INSERT INTO mc_preset_glide_paths (id, preset_id, age, asset_class_id, allocation) VALUES (?, ?, ?, ?, ?)",
      ).run(
        r["id"],
        r["preset_id"],
        r["age"],
        r["asset_class_id"],
        r["allocation"],
      );
    db.close();
  }

  const stored = () => {
    const db = open();
    const rows = db
      .prepare("SELECT * FROM mc_preset_glide_paths ORDER BY id")
      .all() as Record<string, unknown>[];
    db.close();
    return rows;
  };

  it("an untouched install takes the shipped mix as a pending migration, and a later start writes nothing", () => {
    installBefore(OLD_MIX);
    runSQLite();
    const after = stored();
    expect(storedMix(after)).toEqual(withoutZeros(shippedMix()));
    runSQLite();
    expect(stored()).toEqual(after);
  });

  it.each(EDITED)("an edited install (%s) keeps its rows", (_, mix) => {
    installBefore(mix);
    const before = stored();
    runSQLite();
    expect(stored()).toEqual(before);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over keeps the shipped mix", (_, damage) => {
    installBefore(OLD_MIX);
    runSQLite();
    const after = stored();
    for (let run = 0; run < 2; run++) {
      // A new backup file name each run.
      vi.setSystemTime(new Date(`2028-06-15T12:0${run}:00Z`));
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(stored()).toEqual(after);
    }
  });
});
