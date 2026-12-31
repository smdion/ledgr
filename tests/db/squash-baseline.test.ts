/**
 * The squashed baseline alone makes a usable fresh SQLite database, with its
 * hand-written profile seed: without one active Salary and one active
 * Contribution profile a fresh install's pages fail.
 */
import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import * as fs from "fs";
import * as path from "path";

const FOLDER = path.join(process.cwd(), "drizzle-sqlite");
const statements = fs
  .readFileSync(path.join(FOLDER, "0000_v013_initial_schema.sql"), "utf8")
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
    for (const table of ["salary_profiles", "contribution_profiles"])
      expect(db.prepare(`SELECT name, is_active FROM ${table}`).all()).toEqual([
        { name: "Current", is_active: 1 },
      ]);
    expect(count(db, "app_settings")).toBe(0);
  });

  it("seeds nothing where someone is set up already", () => {
    const db = baselineDb();
    db.exec(
      "DELETE FROM salary_profiles; DELETE FROM contribution_profiles; INSERT INTO people (id, name, date_of_birth) VALUES (1, 'Alex', '1980-06-15')",
    );
    for (const stmt of statements.filter((s) => s.includes("INSERT INTO")))
      db.exec(stmt);
    expect(count(db, "salary_profiles")).toBe(0);
    expect(count(db, "contribution_profiles")).toBe(0);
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
