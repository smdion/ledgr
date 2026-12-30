/**
 * The brokerage-only Portfolio money tag (v0126-portfolio-brokerage-only.ts) as the restore step runs
 * it. The real migrator runs the same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { PORTFOLIO_BROKERAGE_ONLY_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0126-portfolio-brokerage-only";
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
  CONVERTED,
  shown,
  TAG,
  TWO_MATCHES,
} from "./portfolio-brokerage-only-cases";

type Row = Record<string, unknown>;
const HEAD = pgJournal.entries.at(-1)!.tag;

describe("the brokerage-only Portfolio money tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it("a retirement account marked Portfolio becomes Retirement money with all its rows, nothing else changes, and a replay writes nothing", () => {
    const tables = structuredClone(BEFORE);
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(shown(tables)).toEqual(AFTER);
    const others = (all: Record<string, Row[]>) =>
      CONVERTED.map((table) =>
        all[table]!.map(
          ({
            parent_category: _category,
            portfolio_by_tax_location: _split,
            ...rest
          }) => rest,
        ),
      );
    expect(others(tables)).toEqual(others(BEFORE));
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(shown(tables)).toEqual(AFTER);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0019_v0125_budget_line_counts_as", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0019_v0125_budget_line_counts_as", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with each account's category",
    (from, dialect) => {
      const backup = structuredClone(BEFORE);
      // SQLite holds a JSON column as text, PostgreSQL as the object.
      if (dialect === "postgres")
        for (const closed of backup["net_worth_annual"]!)
          closed["portfolio_by_tax_location"] = JSON.parse(
            String(closed["portfolio_by_tax_location"]),
          );
      const { tables } = transformFromSource(
        backup,
        { from, to: HEAD },
        dialect,
        "2026-12-04T18:00:00.000Z",
      );
      expect(shown(tables)).toEqual(AFTER);
    },
  );

  it("two matches on one job that would become one are refused, naming both", () => {
    expect(() =>
      convertBackup(structuredClone(TWO_MATCHES), MIGRATION_CONVERTERS, TAG),
    ).toThrow(
      /^This backup can't be restored as it is: .*\(rows: contribution_accounts 301, 304\)\. Nothing was restored\./,
    );
  });
});
