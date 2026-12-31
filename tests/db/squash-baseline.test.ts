/**
 * The squashed baseline alone makes a usable fresh SQLite database, with its
 * hand-written profile seed: without one active Salary and one active
 * Contribution profile a fresh install's pages fail.
 */
import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import * as fs from "fs";
import * as path from "path";
import {
  MIGRATION_CONVERTERS,
  runConverterSqlite,
} from "@/lib/db/migrate/migration-converters";
import journal from "../../drizzle-sqlite/meta/_journal.json";

const FOLDER = path.join(process.cwd(), "drizzle-sqlite");
const statements = fs
  .readFileSync(path.join(FOLDER, "0000_v0114_initial_schema.sql"), "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter(Boolean);

function baselineDb() {
  const db = new Database(":memory:");
  for (const stmt of statements) db.exec(stmt);
  return db;
}
const count = (db: Database.Database, table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

describe("the squashed baseline (SQLite)", () => {
  it("creates every schema table in one migration", () => {
    const { n } = baselineDb()
      .prepare(
        "SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      )
      .get() as { n: number };
    const snapshot = JSON.parse(
      fs.readFileSync(path.join(FOLDER, "meta", "0000_snapshot.json"), "utf8"),
    ) as { tables: Record<string, unknown> };
    expect(n).toBe(Object.keys(snapshot.tables).length);
  });

  it("seeds one active Salary and one active Contribution profile, and a second pass adds none", () => {
    const db = baselineDb();
    for (const stmt of statements.filter((s) => s.includes("INSERT INTO")))
      db.exec(stmt);
    expect(count(db, "salary_profiles")).toBe(1);
    expect(count(db, "contribution_profiles")).toBe(1);
    expect(
      db.prepare("SELECT key, value FROM app_settings ORDER BY key").all(),
    ).toEqual([
      { key: "active_contrib_profile_id", value: "1" },
      { key: "active_salary_profile_id", value: "1" },
      { key: "tax_filing_status_upgrade", value: '"settled"' },
    ]);
  });

  // A fresh install skips the squashed tags' converters, so the seed must
  // hold whatever they would write: else its own backup, which every
  // converter reads on restore, comes back changed.
  it("leaves every squashed tag's converter nothing to write", () => {
    const db = baselineDb();
    const run = new Set(journal.entries.map((e) => e.tag));
    for (const tag of Object.keys(MIGRATION_CONVERTERS).filter(
      (t) => !run.has(t),
    ))
      for (const phase of ["beforeSql", "afterSql"] as const) {
        const result = runConverterSqlite(
          db,
          MIGRATION_CONVERTERS,
          tag,
          phase,
          new Date("2026-06-15T12:00:00Z"),
        );
        const { updates = 0, inserts = 0, deletes = 0 } = result ?? {};
        expect([tag, updates + inserts + deletes]).toEqual([tag, 0]);
      }
  });

  it("keeps one speculative job per person (a partial unique index)", () => {
    const db = baselineDb();
    db.exec(
      "INSERT INTO people (id, name, date_of_birth) VALUES (1, 'Alex', '1980-06-15')",
    );
    const add = (speculative: number) =>
      db.exec(
        `INSERT INTO jobs (person_id, employer_name, start_date, is_speculative) VALUES (1, 'Example Co', '2020-01-01', ${speculative})`,
      );
    add(0);
    add(0);
    add(1);
    expect(() => add(1)).toThrow(/UNIQUE/);
  });
});
