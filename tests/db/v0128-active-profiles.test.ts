/**
 * The active-profile tag (v0128-active-profiles.ts) as the restore step runs it. The real migrator
 * runs it on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import {
  ACTIVE_PROFILES_CONVERTER as CONVERTER,
  ACTIVE_PROFILES_TAG as TAG,
} from "@/lib/db/migrate/v0128-active-profiles";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const HEAD = pgJournal.entries.at(-1)!.tag;

const KINDS = [
  ["contribution", "contribution_profiles", "active_contrib_profile_id"],
  ["salary", "salary_profiles", "active_salary_profile_id"],
  ["retirement", "retirement_profiles", "active_retirement_profile_id"],
] as const;

/** Two profiles of each kind (ids 11 and 12), and a setting per kind holding `value` as stored;
 *  undefined stores none. */
function household(value: unknown): Tables {
  const tables: Tables = {
    app_settings:
      value === undefined
        ? []
        : KINDS.map(([, , key], i) => ({ id: i + 1, key, value })),
  };
  for (const [kind, table] of KINDS)
    tables[table] = [12, 11].map((id) => ({
      id,
      name: `Example ${kind} ${id}`,
      is_active: false,
    }));
  return tables;
}

/** Each kind's active ids. */
const activeIn = (tables: Tables) =>
  Object.fromEntries(
    KINDS.map(([kind, table]) => [
      kind,
      tables[table]!.filter((p) =>
        [true, 1].includes(p["is_active"] as never),
      ).map((p) => p["id"]),
    ]),
  );
const keysOf = (tables: Tables) => tables["app_settings"]!.map((s) => s["key"]);

const convert = (tables: Tables) =>
  convertBackup(tables, MIGRATION_CONVERTERS, TAG);

describe("the active-profile tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it.each([
    ["a number", 12],
    ["numeric text", '"12"'],
  ])(
    "the profile a setting names (%s) becomes active, the setting moves to a key nothing reads, and a replay writes nothing",
    (_, value) => {
      const tables = household(value);
      convert(tables);
      expect(activeIn(tables)).toEqual({
        contribution: [12],
        salary: [12],
        retirement: [12],
      });
      expect(keysOf(tables)).toEqual(
        KINDS.map(([, , key]) => `converted_${key}`),
      );
      expectRestoreReplaySafe(CONVERTER, tables);
    },
  );

  it.each([
    ["names a profile that is gone", 99],
    ["isn't an id", '"abc"'],
    ["is null", null],
    ["was never saved", undefined],
  ])(
    "a setting that %s leaves none active, and the first Retirement Profile, as the app read it",
    (_, value) => {
      const tables = household(value);
      convert(tables);
      expect(activeIn(tables)).toEqual({
        contribution: [],
        salary: [],
        retirement: [11],
      });
      expectRestoreReplaySafe(CONVERTER, tables);
    },
  );

  it("a kind the household has since left with none active stays so when its backup restores", () => {
    const tables = household(12);
    convert(tables);
    for (const row of tables["salary_profiles"]!) row["is_active"] = false;
    const kept = structuredClone(tables);
    convert(tables);
    expect(tables).toEqual(kept);
  });

  it("logs each profile it marks, and each setting that named none", () => {
    const { notes } = CONVERTER.convert(household(99));
    expect(notes).toEqual([
      "no active Contribution Profile: its setting named no profile",
      "no active Salary Profile: its setting named no profile",
      "active Retirement Profile: id 11: its setting named no profile",
    ]);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0020_v0126_portfolio_brokerage_only", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0020_v0126_portfolio_brokerage_only", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with the same profiles active",
    (from, dialect) => {
      const backup = household(12);
      for (const [, table] of KINDS)
        for (const row of backup[table]!) delete row["is_active"];
      const { tables } = transformFromSource(
        backup,
        { from, to: HEAD },
        dialect,
        "2026-12-31T18:00:00.000Z",
      );
      expect(activeIn(tables as Tables)).toEqual({
        contribution: [12],
        salary: [12],
        retirement: [12],
      });
    },
  );
});
