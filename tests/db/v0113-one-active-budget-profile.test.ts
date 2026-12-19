/**
 * The one-active-budget-profile tag (v0113-one-active-budget-profile.ts) as the restore step runs
 * it: of the budget profiles marked active, the lowest id stays active and the others are marked
 * inactive; no profile or budget item is deleted or moved, and a replay writes nothing.
 */
import { describe, it, expect } from "vitest";
import {
  ONE_ACTIVE_BUDGET_PROFILE_CONVERTER,
  ONE_ACTIVE_BUDGET_PROFILE_TAG,
} from "@/lib/db/migrate/v0113-one-active-budget-profile";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import { asBool } from "@/lib/db/migrate/converter-rows";
import {
  ACTIVE_AFTER,
  ITEMS,
  PROFILES,
} from "./one-active-budget-profile-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);

type Form = readonly [unknown, unknown];
/** How each stored form writes true and false. */
const FORMS: [string, Form][] = [
  ["SQLite 1/0", [1, 0]],
  ["PostgreSQL true/false", [true, false]],
  ["older text", ["1", "0"]],
  ["older text words", ["true", "false"]],
];

const backup = ([yes, no]: Form = [1, 0]) => ({
  budget_profiles: PROFILES.map(([id, name, before]) => ({
    id,
    name,
    column_labels: '["Standard"]',
    is_active: before ? yes : no,
  })),
  budget_items: ITEMS.map(([id, profileId, amount]) => ({
    id,
    profile_id: profileId,
    category: "Invented",
    subcategory: "Invented line",
    amounts: JSON.stringify([amount]),
  })),
});

type Rows = Record<string, unknown[]>;
const rowsOf = (t: Rows, table: string) =>
  (t[table] ?? []) as Record<string, unknown>[];
const activeById = (t: Rows) =>
  Object.fromEntries(
    rowsOf(t, "budget_profiles").map((r) => [
      Number(r["id"]),
      asBool(r["is_active"]) === true,
    ]),
  );

const plainTrueIds = (t: Rows) =>
  rowsOf(t, "budget_profiles")
    .filter((r) => r["is_active"] === true || r["is_active"] === 1)
    .map((r) => Number(r["id"]));

describe("the one-active-budget-profile tag", () => {
  it("is a journal tag after the JSON-quote tag in both dialects, its converter before the SQL", () => {
    expect(TAGS.indexOf(ONE_ACTIVE_BUDGET_PROFILE_TAG)).toBeGreaterThan(
      TAGS.indexOf("0034_v0113_sqlite_json_quote"),
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(ONE_ACTIVE_BUDGET_PROFILE_TAG)).toEqual([
      ONE_ACTIVE_BUDGET_PROFILE_CONVERTER,
    ]);
    expect(ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.runs).toBe("beforeSql");
    expect("rowCounts" in ONE_ACTIVE_BUDGET_PROFILE_CONVERTER).toBe(false);
  });

  it.each(FORMS)(
    "keeps the lowest active id (%s); items stay, and a replay, twice, writes nothing",
    (_, form) => {
      const tables = expectRestoreReplaySafe(
        ONE_ACTIVE_BUDGET_PROFILE_CONVERTER,
        backup(form),
      );
      expect(activeById(tables)).toEqual(ACTIVE_AFTER);
      // Stored as every reader and the index read true, on either dialect.
      expect(plainTrueIds(tables)).toEqual([3]);
      expect(rowsOf(tables, "budget_profiles")).toHaveLength(PROFILES.length);
      expect(tables["budget_items"]).toEqual(backup(form).budget_items);
    },
  );

  it("writes false to the others only, and notes the counts and the id kept", () => {
    const r = ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.convert(backup());
    expect(r.updates).toEqual([
      { table: "budget_profiles", id: 4, set: { is_active: false } },
      { table: "budget_profiles", id: 7, set: { is_active: false } },
    ]);
    expect(r.notes).toEqual([
      "budget profiles marked inactive: 2 of 3 marked active (id 3 stays active)",
    ]);
  });

  it("writes true to the kept row when it holds another spelling", () => {
    const r = ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.convert(
      backup(["true", "false"]),
    );
    expect(r.updates.map((u) => [u.id, u.set["is_active"]])).toEqual([
      [3, true],
      [4, false],
      [7, false],
    ]);
  });

  it.each([
    ["no profile marked active", [false, false]],
    ["one profile marked active", [false, true]],
  ])("writes nothing with %s", (_, flags) => {
    const r = ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.convert({
      budget_profiles: flags.map((active, i) => ({
        id: i + 1,
        name: `Invented ${i}`,
        is_active: active,
      })),
    });
    expect(r.updates).toEqual([]);
  });

  it("leaves a flag it can't read as stored, and doesn't count it as active", () => {
    const r = ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.convert({
      budget_profiles: [
        { id: 1, name: "Invented odd", is_active: "yes" },
        { id: 2, name: "Invented empty", is_active: null },
        { id: 5, name: "Invented on", is_active: true },
      ],
    });
    expect(r.updates).toEqual([]);
  });

  it("reads a backup with no budget profiles table as nothing to do", () => {
    expect(ONE_ACTIVE_BUDGET_PROFILE_CONVERTER.convert({}).updates).toEqual([]);
  });

  // v0.9.0, v0.11.1 and v0.11.3 backups each convert on restore.
  it.each([
    ["0004_v090_debts", "sqlite"],
    ["0024_v0111_spouse_link", "sqlite"],
    ["0034_v0113_sqlite_json_quote", "sqlite"],
    ["0004_v090_debts", "postgres"],
    ["0024_v0111_spouse_link", "postgres"],
    ["0034_v0113_sqlite_json_quote", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with the lowest active id the only one active",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(dialect === "sqlite" ? [1, 0] : [true, false]),
        { from, to: TAGS.at(-1)! },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      expect(activeById(tables)).toEqual(ACTIVE_AFTER);
      expect(plainTrueIds(tables)).toEqual([3]);
    },
  );

  it("a SQLite backup holding the flag as text restores the kept row as true", () => {
    const { tables } = transformFromSource(
      backup(["true", "false"]),
      { from: "0034_v0113_sqlite_json_quote", to: TAGS.at(-1)! },
      "sqlite",
      "2026-06-15T12:00:00.000Z",
    );
    expect(plainTrueIds(tables)).toEqual([3]);
  });
});
