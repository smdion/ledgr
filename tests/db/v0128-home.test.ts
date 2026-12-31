/**
 * The home tag (v0128-home.ts) as the restore step runs it. The real migrator runs the same rows on
 * both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import {
  DROP_LOAN_HOME_VALUES_TAG,
  HOME_CONVERTER as CONVERTER,
} from "@/lib/db/migrate/v0128-home";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER,
  BEFORE,
  connection,
  homeValueLink,
  loan,
  shown,
  TAG,
} from "./home-cases";

const HEAD = pgJournal.entries.at(-1)!.tag;

function converted(tables: Record<string, unknown[]>) {
  const copy = structuredClone(tables);
  convertBackup(copy, MIGRATION_CONVERTERS, TAG);
  return shown(copy);
}

describe("the home tag", () => {
  it("is in both journals before the tag that drops the loan's columns", () => {
    for (const journal of [pgJournal, sqliteJournal]) {
      const tags = journal.entries.map((e) => e.tag);
      expect(tags).toContain(TAG);
      expect(tags.indexOf(DROP_LOAN_HOME_VALUES_TAG)).toBeGreaterThan(
        tags.indexOf(TAG),
      );
    }
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
  });

  it("makes the home from the active loan, relinks its feed, keeps every loan's values, and a replay writes nothing", () => {
    const tables = structuredClone(BEFORE);
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(shown(tables)).toEqual(AFTER);
  });

  it.each([
    [
      "with no active loan, the first by id",
      [loan(2, false, "200000", null), loan(1, false, "150000", "0")],
      [[150_000, 0]],
    ],
    ["with no loan, none", [], []],
  ])("%s", (_what, loans, homes) => {
    expect(converted({ mortgage_loans: loans }).homes).toEqual(homes);
  });

  it("a link to a deleted loan's home value goes", () => {
    const tables = {
      mortgage_loans: [],
      api_connections: [connection(1, "ynab", [homeValueLink(9, "r-gone")])],
    };
    expect(converted(tables).links).toEqual({ ynab: [] });
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0022_v0128_drop_stored_totals", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0022_v0128_drop_stored_totals", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with its home, and its loans without the old columns",
    (from, dialect) => {
      const backup = structuredClone(BEFORE);
      for (const c of backup["api_connections"]!) {
        // Its credentials are another tag's business, and need the install's key.
        delete c["config"];
        // SQLite holds a JSON column as text, PostgreSQL as the object.
        if (dialect === "postgres")
          c["account_mappings"] = JSON.parse(String(c["account_mappings"]));
      }
      const { tables } = transformFromSource(
        backup,
        { from, to: HEAD },
        dialect,
        "2026-12-04T18:00:00.000Z",
      );
      expect(shown(tables)).toEqual(AFTER);
      for (const row of tables["mortgage_loans"] as object[])
        expect(Object.keys(row).join()).not.toMatch(/property_value|estimated/);
    },
  );
});
