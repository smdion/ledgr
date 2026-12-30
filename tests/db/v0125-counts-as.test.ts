/**
 * Tag 0018: each budget line's "Counts as" is filled once from the mapping by category name. A
 * backup from before the tag restores the same way; one taken at the tag keeps a line left unsorted.
 * The real migrator runs the SQL on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { COUNTS_AS_TAG as TAG } from "@/lib/db/backup/restore-counts-as";
import { CASES, CATEGORIES } from "./counts-as-cases";

type Row = Record<string, unknown>;

/** The tag right before it, whatever its number. */
const BEFORE =
  pgJournal.entries[pgJournal.entries.findIndex((e) => e.tag === TAG) - 1]!.tag;
const line = (category: string, i: number): Row => ({
  id: i + 1,
  profile_id: 1,
  category,
  subcategory: `Line ${i + 1}`,
  amounts: [100],
  is_essential: true,
  sort_order: i,
});

const restored = (from: string, items: Row[], stored: string | null) =>
  transformFromSource(
    {
      budget_items: items,
      app_settings:
        stored === null
          ? []
          : [{ id: 1, key: "living_cost_mapping", value: JSON.parse(stored) }],
    },
    { from, to: pgJournal.entries.at(-1)!.tag },
    "postgres",
    "2026-12-15T12:00:00.000Z",
  ).tables["budget_items"] as Row[];

describe("the Counts as tag", () => {
  it("is in both journals", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
  });

  it.each(CASES)("a backup from before it: %s", (_, stored, after) => {
    const rows = restored(BEFORE, CATEGORIES.map(line), stored);
    expect(
      Object.fromEntries(rows.map((r) => [r["category"], r["counts_as"]])),
    ).toEqual(after);
  });

  it("a backup taken at it keeps each line's choice, a line left unsorted too", () => {
    const rows = restored(
      TAG,
      [
        { ...line("Housing", 0), counts_as: null },
        { ...line("Food", 1), counts_as: "personal" },
      ],
      null,
    );
    expect(rows.map((r) => r["counts_as"])).toEqual([null, "personal"]);
  });
});
