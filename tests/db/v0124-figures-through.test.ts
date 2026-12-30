/**
 * The figures-through tag (v0124-figures-through.ts) as the restore step runs it. The real migrator
 * runs the same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { FIGURES_THROUGH_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0124-figures-through";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import { AFTER, days, RECORDS, SETTINGS, TAG } from "./figures-through-cases";

type Row = Record<string, unknown>;
const HEAD = pgJournal.entries.at(-1)!.tag;
const UPGRADED = "2026-12-04T18:00:00.000Z";

const backup = (
  settings: Partial<typeof SETTINGS> = SETTINGS,
): Record<string, Row[]> => ({
  app_settings: Object.entries(settings).map(([key, value], i) => ({
    id: i + 1,
    key,
    value,
  })),
  account_performance: RECORDS.map((r) => ({ ...r })),
});
const records = (tables: Record<string, unknown[]>) =>
  tables["account_performance"] as Row[];

describe("the figures-through tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it("each row gets its day, no figure changes, and a replay writes nothing", () => {
    const tables = backup();
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(days(records(tables))).toEqual(AFTER);
    expect(
      records(tables).map(({ figures_through: _day, ...figures }) => figures),
    ).toEqual(RECORDS);
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(days(records(tables))).toEqual(AFTER);
  });

  it("never moves a day a row already has", () => {
    const tables = backup();
    records(tables)[0]!["figures_through"] = "2026-03-31";
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(days(records(tables))[0]!.day).toBe("2026-03-31");
  });

  it("with no stamp stored, money recorded runs to the day of the upgrade", () => {
    const tables = backup({});
    convertBackup(tables, MIGRATION_CONVERTERS, TAG, [], new Date(UPGRADED));
    expect(days(records(tables)).slice(0, 2)).toEqual([
      { id: 101, day: "2026-12-04" },
      { id: 102, day: null },
    ]);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0013_v0123_social_security_not_entered", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0013_v0123_social_security_not_entered", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with each row's day",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(),
        { from, to: HEAD },
        dialect,
        UPGRADED,
      );
      expect(days(records(tables))).toEqual(AFTER);
    },
  );
});
