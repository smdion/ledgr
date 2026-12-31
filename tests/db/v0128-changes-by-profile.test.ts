/**
 * The Changes by year tag (v0128-changes-by-profile.ts) as the restore step runs it. The real
 * migrator runs the same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { CHANGES_BY_PROFILE_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-changes-by-profile";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER_IN_ORDER as AFTER,
  BEFORE,
  shown,
  TAG,
} from "./changes-by-profile-cases";

type Row = Record<string, unknown>;
const HEAD = pgJournal.entries.at(-1)!.tag;

describe("the Changes by year tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it("each household-wide change becomes every Retirement Profile's own, the Brokerage events stay the household's, and a replay writes nothing", () => {
    const tables = structuredClone(BEFORE);
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(shown(tables)).toEqual(AFTER);
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(shown(tables)).toEqual(AFTER);
  });

  it("a change a profile's owner deleted since stays deleted when a backup of it restores", () => {
    const tables = structuredClone(BEFORE);
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    const changes = tables["retirement_salary_overrides"] as Row[];
    tables["retirement_salary_overrides"] = changes.filter(
      (r) => r["profile_id"] !== 812,
    );
    const kept = structuredClone(tables);
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(tables).toEqual(kept);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0020_v0126_portfolio_brokerage_only", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0020_v0126_portfolio_brokerage_only", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with each profile's own changes",
    (from, dialect) => {
      const backup = structuredClone(BEFORE);
      // SQLite holds a JSON column as text, PostgreSQL as the object.
      if (dialect === "postgres")
        for (const [table, column] of [
          ["projection_overrides", "overrides"],
          ["contribution_profiles", "contribution_active_fields"],
        ] as const)
          for (const row of backup[table]!)
            row[column] = JSON.parse(String(row[column]));
      const { tables } = transformFromSource(
        backup,
        { from, to: HEAD },
        dialect,
        "2026-12-31T18:00:00.000Z",
      );
      expect(shown(tables)).toEqual(AFTER);
    },
  );

  it("a household with no Retirement Profile keeps its changes as they were", () => {
    const tables: Record<string, Row[]> = {
      ...structuredClone(BEFORE),
      retirement_profiles: [],
    };
    const before = structuredClone(tables);
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(tables).toEqual(before);
  });

  it("a household-wide change beside a profile's own is refused, naming the rows", () => {
    const tables = structuredClone(BEFORE);
    tables["projection_overrides"]![0]!["profile_id"] = 811;
    expect(() => convertBackup(tables, MIGRATION_CONVERTERS, TAG)).toThrow(
      /^This backup can't be restored as it is: .*\(rows: retirement_salary_overrides 831, 832; projection_overrides 842\)\. Nothing was restored\./,
    );
  });
});
