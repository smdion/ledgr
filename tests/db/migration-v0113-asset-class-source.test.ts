/**
 * The asset-class source tag through the real SQLite migrator: an install
 * holding the class rows as shipped before the tag ends with today's
 * shipped rows (the sourced stock row, every class's source, years and
 * kind), as a pending migration and in either squash replay, twice over,
 * and a later start writes nothing. A fresh install seeded from the
 * shipped file holds the same rows.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { installSqliteBefore } from "./install-before";
import {
  TAG,
  insertsBeforeTag,
  shippedView,
  storedView,
} from "./asset-class-source-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const FILE = readSimulationPresetsFile();
const SHIPPED = shippedView(FILE);

describe("the asset-class source tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-class-source-"));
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

  /** An install migrated to just before the tag, holding the old shipped
   *  preset rows; the journal is then the shipped one, so the tag is
   *  pending and the seed finds the preset tables filled. */
  function installBefore() {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const s of insertsBeforeTag(FILE, "sqlite"))
      db.prepare(s.sql).run(...s.params);
    db.close();
  }

  /** The class rows as stored, read as shippedView reads the file. */
  const stored = () => {
    const db = open();
    const rows = db.prepare("SELECT * FROM asset_class_params").all();
    db.close();
    return storedView(rows as Record<string, unknown>[]);
  };

  it("converts as a pending migration, and a later start writes nothing", () => {
    installBefore();
    runSQLite();
    expect(stored()).toEqual(SHIPPED);
    runSQLite();
    expect(stored()).toEqual(SHIPPED);
  });

  it.each([
    [
      "a recorded hash that no longer matches",
      "UPDATE __drizzle_migrations SET hash = 'not-a-hash' WHERE id = (SELECT max(id) FROM __drizzle_migrations)",
    ],
    ["a cleared journal", "DELETE FROM __drizzle_migrations"],
  ])("a squash replay (%s) twice over keeps today's rows", (_, damage) => {
    installBefore();
    runSQLite();
    for (let run = 0; run < 2; run++) {
      const db = open();
      db.exec(damage);
      db.close();
      runSQLite();
      expect(stored()).toEqual(SHIPPED);
    }
  });

  it("a household's own Cash figures stay as stored, with a kind and no source", () => {
    installBefore();
    const db = open();
    db.prepare(
      "UPDATE asset_class_params SET std_dev = '0.02' WHERE name = 'Cash'",
    ).run();
    db.close();
    runSQLite();
    expect(stored().find((c) => c.name === "Cash")).toMatchObject({
      std_dev: 0.02,
      source: null,
      kind: "arithmetic",
    });
  });

  it("a fresh install seeded from the shipped file holds the same rows", () => {
    runSQLite();
    expect(stored()).toEqual(SHIPPED);
  });
});
