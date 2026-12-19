/**
 * The drop tag through the real SQLite migrator: an install at the tag
 * before it (the per-person rows already copied, the marker set, a change
 * edited since) loses the per-person table and the marker, and keeps its
 * changes; as a pending migration and in either squash replay, twice over.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { reconcileSqliteReferenceData, runSQLite } from "../../db-migrate";
import { installSqliteBefore } from "./install-before";
import { linkMigratorData } from "./migrator-data";
import { childFailure } from "../helpers/child-failure";
import { OLD_ROWS, PEOPLE, PROFILES } from "./budget-changes-cases";
import {
  CHANGES,
  EXPECTED,
  SETTINGS,
  TAG,
} from "./drop-budget-overrides-cases";
import { insertsBeforeTag } from "./asset-class-source-cases";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
/** The preset rows such an install held, as shipped then. */
const PRESETS = readSimulationPresetsFile();

describe("the drop tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-drop-"));
    fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
      recursive: true,
    });
    linkMigratorData(REPO, dir);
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
    reconcileSqliteReferenceData(); // an install then held its reference rows
    const db = open();
    for (const s of insertsBeforeTag(PRESETS, "sqlite"))
      db.prepare(s.sql).run(...s.params);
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
    for (const c of CHANGES)
      db.prepare(
        "INSERT INTO retirement_budget_changes (id, profile_id, projection_year, override_monthly_budget) VALUES (?, ?, ?, ?)",
      ).run(c.id, c.profile_id, c.projection_year, c.override_monthly_budget);
    for (const s of SETTINGS)
      db.prepare(
        "INSERT INTO app_settings (id, key, value) VALUES (?, ?, ?)",
      ).run(s.id, s.key, JSON.stringify(s.value));
    db.close();
  }

  /** Whether the old table is there, the settings' keys, and the changes. */
  const state = () => {
    const db = open();
    const table = db
      .prepare(
        "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'retirement_budget_overrides'",
      )
      .get() as { n: number };
    const keys = (
      db
        .prepare(
          `SELECT key FROM app_settings WHERE key IN (${SETTINGS.map(() => "?").join(", ")}) ORDER BY key`,
        )
        .all(...SETTINGS.map((s) => s.key)) as { key: string }[]
    ).map((r) => r.key);
    const changes = db
      .prepare(
        "SELECT id, profile_id, projection_year, override_monthly_budget FROM retirement_budget_changes ORDER BY id",
      )
      .all() as Record<string, unknown>[];
    db.close();
    return {
      oldTable: table.n === 1,
      keys,
      changes: changes.map((c) => ({
        ...c,
        override_monthly_budget: Number(c["override_monthly_budget"]),
      })),
    };
  };

  it("drops as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(state()).toEqual(EXPECTED);
    runSQLite();
    expect(state()).toEqual(EXPECTED);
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
      expect(state()).toEqual(EXPECTED);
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
        `retirement_budget_overrides (dropped, allowed by a pending tag): ${OLD_ROWS.length} →`,
      );
      expect(out).toContain("app_settings (shrinks, allowed by a pending tag)");
      expect(r.stdout).toContain("MIGRATION TEST PASSED");
    },
  );
});
