/**
 * The property-tax-by-year tag (v0114-property-tax-years.ts) as the restore step and SQLite run
 * it: a year's entries become one, no year's total moves, and a replay writes nothing. The real
 * migrator runs it on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { PROPERTY_TAX_YEARS_CONVERTER } from "@/lib/db/migrate/v0114-property-tax-years";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { MigrationRefusal } from "@/lib/db/migrate/converter-refusal";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import {
  expectRestoreReplaySafe,
  expectSqliteReplaySafe,
} from "./converter-replay";
import { centsByYear, ENTRIES, MERGED } from "./property-tax-years-cases";

const HEAD = pgJournal.entries.at(-1)!.tag;
const PROPERTY_TAX_YEARS_TAG = pgJournal.entries.find((e) =>
  e.tag.endsWith("_property_tax_years"),
)!.tag;

type Stored = (typeof ENTRIES)[number];
const backup = (): Record<string, unknown[]> => ({
  property_taxes: structuredClone(ENTRIES) as Stored[],
});
const taxRows = (tables: Record<string, unknown[]>) =>
  (tables["property_taxes"] as Stored[]).toSorted((a, b) => a.year - b.year);
const withoutLoan = (rows: readonly Stored[]) =>
  rows.map(({ loan_id: _loan, ...rest }) => rest);
const convertOne = (rows: readonly unknown[]) =>
  PROPERTY_TAX_YEARS_CONVERTER.convert({ property_taxes: rows });

describe("the property-tax-by-year tag", () => {
  it("is in both journals, with its converter before the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(
        PROPERTY_TAX_YEARS_TAG,
      );
    expect(MIGRATION_CONVERTERS[PROPERTY_TAX_YEARS_TAG]).toBe(
      PROPERTY_TAX_YEARS_CONVERTER,
    );
    expect(PROPERTY_TAX_YEARS_CONVERTER.runs).toBe("beforeSql");
  });

  it("leaves one entry a year on the lowest id, moves no total, and replays to nothing", () => {
    const rows = taxRows(
      expectRestoreReplaySafe(PROPERTY_TAX_YEARS_CONVERTER, backup()),
    );
    expect(withoutLoan(rows)).toEqual(MERGED);
    expect(centsByYear(rows)).toEqual(centsByYear(ENTRIES));
  });

  it("does the same on SQLite", () => {
    const db = new Database(":memory:");
    db.exec(
      "CREATE TABLE property_taxes (id integer PRIMARY KEY, loan_id integer, year integer, assessed_value text, tax_amount text, note text)",
    );
    const insert = db.prepare(
      "INSERT INTO property_taxes VALUES (@id, @loan_id, @year, @assessed_value, @tax_amount, @note)",
    );
    for (const row of ENTRIES) insert.run(row);
    expectSqliteReplaySafe(db, PROPERTY_TAX_YEARS_CONVERTER);
    expect(
      db
        .prepare(
          "SELECT id, year, assessed_value, tax_amount, note FROM property_taxes ORDER BY year",
        )
        .all(),
    ).toEqual(MERGED);
    db.close();
  });

  it("logs the years and the counts, never an amount", () => {
    expect(convertOne(ENTRIES).notes).toEqual([
      "property tax 2022: 2 entries added into one",
      "property tax 2023: 2 entries added into one",
      "property tax 2024: 3 entries added into one",
    ]);
  });

  it("compares assessed values as numbers, and treats a blank one as missing", () => {
    const pair = (a: unknown, b: unknown) =>
      convertOne(
        [a, b].map((assessed_value, i) => ({
          id: i + 1,
          year: 2024,
          tax_amount: "1",
          assessed_value,
          note: null,
        })),
      ).updates[0]!.set["assessed_value"];
    expect(pair("350000", "350000.00")).toBe("350000");
    expect(pair("0", "0.00")).toBe("0");
    expect(pair("", "")).toBeNull();
    expect(pair(null, null)).toBeNull();
    expect(pair("350000", "unknown")).toBeNull();
  });

  it.each([
    ["no table", {}],
    ["no entries", { property_taxes: [] }],
    ["one entry a year", { property_taxes: ENTRIES.slice(0, 2) }],
  ])("writes nothing with %s", (_, tables) => {
    expect(PROPERTY_TAX_YEARS_CONVERTER.convert(tables)).toEqual({
      updates: [],
      deletes: [],
      notes: [],
    });
  });

  it("refuses a year it can't add up, naming the row and not the value", () => {
    const tables = backup();
    tables["property_taxes"]![2] = { ...ENTRIES[2], tax_amount: "abc" };
    const run = () =>
      convertBackup(tables, MIGRATION_CONVERTERS, PROPERTY_TAX_YEARS_TAG);
    expect(run).toThrow(MigrationRefusal);
    expect(run).toThrow(/rows: property_taxes 3; fields: tax_amount/);
    expect(run).not.toThrow(/abc/);
  });

  it("leaves an amount it can't read alone in a year with one entry", () => {
    expect(
      convertOne([{ id: 1, year: 2024, tax_amount: "abc" }]).updates,
    ).toEqual([]);
  });

  it.each([
    ["0004_v090_debts", "sqlite"],
    ["0047_v0113_published_mixes", "sqlite"],
    ["0003_v0114_drop_default_trials", "sqlite"],
    ["0004_v090_debts", "postgres"],
    ["0047_v0113_published_mixes", "postgres"],
    ["0003_v0114_drop_default_trials", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores one entry a year, with no loan",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(),
        { from, to: HEAD },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      expect(taxRows(tables)).toEqual(MERGED);
    },
  );
});
