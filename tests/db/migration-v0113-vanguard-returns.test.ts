/**
 * The Vanguard returns tag through the real SQLite migrator: an install holding the class rows as
 * tag 0042 leaves them ends with today's shipped rows, as a pending migration and in either
 * squash replay, twice over; a household's own figures stay.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { runSQLite } from "../../db-migrate";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { installSqliteBefore } from "./install-before";
import { shippedView, storedView } from "./asset-class-source-cases";
import {
  TAG,
  editedRows,
  insertsOf,
  ledgrRows,
} from "./vanguard-returns-cases";

const REPO = process.cwd();
const FOLDER = "drizzle-sqlite";
const SHIPPED = shippedView(readSimulationPresetsFile());

describe("the Vanguard returns tag through the real migrator (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const open = () => new Database(process.env.SQLITE_PATH!);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-vanguard-"));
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

  function installBefore(rows = ledgrRows()) {
    installSqliteBefore(dir, TAG);
    const db = open();
    for (const s of insertsOf(rows, "sqlite"))
      db.prepare(s.sql).run(...s.params);
    db.close();
  }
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

  it("a household's own figures stay as stored, with no source", () => {
    installBefore(editedRows());
    runSQLite();
    expect(stored().find((c) => c.name === "Cash")).toMatchObject({
      mean_return: 0.03,
      std_dev: 0.02,
      source: null,
      kind: "arithmetic",
    });
    expect(stored().find((c) => c.name === "TIPS")).toEqual(
      SHIPPED.find((c) => c.name === "TIPS"),
    );
  });
});
