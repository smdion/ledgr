/**
 * The preset tweaks tag through the real SQLite migrator: an install at the tag before it (the
 * preset rows as shipped then, one tweaked, one return override) loses the tweak columns and the
 * override table, and keeps every preset row and glide-path row; as a pending migration and in
 * either squash replay, twice over.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import { childFailure } from "../helpers/child-failure";
import { insertsBeforeTag } from "./asset-class-source-cases";
import {
  DROPPED_TABLE,
  KEPT_COLUMNS,
  OVERRIDE,
  PRESET_ID,
  TAG,
  TWEAKS,
} from "./drop-preset-tweaks-cases";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const PRESETS = readSimulationPresetsFile();

describe("the preset tweaks tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-tweaks-"));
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

  /** An install migrated to just before the tag, holding the invented rows;
   *  the journal is then the shipped one, so the tag is pending. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const s of insertsBeforeTag(PRESETS, "sqlite"))
      db.prepare(s.sql).run(...s.params);
    const columns = Object.keys(TWEAKS);
    db.prepare(
      `UPDATE mc_presets SET ${columns.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
    ).run(...Object.values(TWEAKS), PRESET_ID);
    db.prepare(
      `INSERT INTO ${DROPPED_TABLE} (id, preset_id, asset_class_id, mean_return) VALUES (?, ?, ?, ?)`,
    ).run(...Object.values(OVERRIDE));
    db.close();
  }

  /** Whether the table is there, the preset columns, and the preset and mix rows. */
  const state = () => {
    const db = open();
    const table = db
      .prepare(
        "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?",
      )
      .get(DROPPED_TABLE) as { n: number };
    const columns = (
      db.prepare("PRAGMA table_info(mc_presets)").all() as { name: string }[]
    ).map((c) => c.name);
    const presets = db
      .prepare(`SELECT ${KEPT_COLUMNS.join(", ")} FROM mc_presets ORDER BY id`)
      .all();
    const mixRows = (
      db.prepare("SELECT count(*) AS n FROM mc_preset_glide_paths").get() as {
        n: number;
      }
    ).n;
    db.close();
    return { table: table.n === 1, columns, presets, mixRows };
  };

  /** The preset rows and mix count as the install held them. */
  const kept = () => ({
    presets: PRESETS.mc_presets.map((p, i) => ({
      id: i + 1,
      key: p.key,
      label: p.label,
      default_trials: p.default_trials,
      sort_order: p.sort_order,
      is_active: p.is_active ? 1 : 0,
    })),
    mixRows: PRESETS.mc_preset_glide_paths.length,
  });
  const expected = () => ({ table: false, columns: KEPT_COLUMNS, ...kept() });

  it("the install before the tag holds the tweaks and the override", () => {
    installBefore();
    const before = state();
    expect(before.table).toBe(true);
    expect(before.columns).toEqual(
      expect.arrayContaining([...KEPT_COLUMNS, ...Object.keys(TWEAKS)]),
    );
  });

  it("drops as a pending migration, and a later start changes nothing", () => {
    installBefore();
    runSQLite();
    expect(state()).toEqual(expected());
    runSQLite();
    expect(state()).toEqual(expected());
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
      expect(state()).toEqual(expected());
    }
  });

  it(
    "passes the release gate's migration test, whose row-count check requires the declared drop",
    { timeout: 180_000 },
    () => {
      installBefore();
      const childEnv: NodeJS.ProcessEnv = { ...process.env };
      for (const key of Object.keys(childEnv))
        if (key.startsWith("VITEST")) delete childEnv[key];
      delete childEnv.SQLITE_PATH;
      delete childEnv.DATABASE_URL;
      childEnv.ENCRYPTION_KEY = randomBytes(32).toString("base64");
      const r = spawnSync(
        "bash",
        [
          path.join(REPO, "scripts", "test-migration.sh"),
          path.join(dir, "ledgr.db"),
        ],
        { cwd: REPO, env: childEnv, encoding: "utf8", timeout: 180_000 },
      );
      if (r.status !== 0) throw childFailure("test-migration.sh", r);
      const out = `${r.stdout}\n${r.stderr}`;
      expect(out).toContain(
        `${DROPPED_TABLE} (dropped, allowed by a pending tag): 1 →`,
      );
      expect(r.stdout).toContain("MIGRATION TEST PASSED");
    },
  );
});
