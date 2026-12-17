/**
 * The More stocks mix tag (v0113-more-stocks-mix.ts) as the restore step runs it: More stocks
 * rows that still hold the old shipped mix take the shipped file's rows at 65, 75 and 85; a mix
 * the household changed stays as stored; a replay writes nothing. Invented installs only
 * (more-stocks-mix-cases.ts).
 */
import { describe, it, expect } from "vitest";
import {
  MORE_STOCKS_MIX_CONVERTER,
  NEW_MORE_STOCKS_AGES,
  OLD_MORE_STOCKS_MIX,
} from "@/lib/db/migrate/v0113-more-stocks-mix";
import { GROWTH_MODEL_MERGE_KEY } from "@/lib/db/migrate/v0113-growth-model";
import {
  MIGRATION_CONVERTERS,
  tagConverters,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  BALANCED,
  CLASSES,
  EDITED,
  OLD_MIX,
  presetTables,
  shippedMix,
  storedMix,
  TAG,
  withoutZeros,
} from "./more-stocks-mix-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);
type Row = Record<string, unknown>;
const rows = (t: Record<string, unknown[]>, name: string) =>
  (t[name] ?? []) as Row[];

describe("the More stocks mix tag", () => {
  it("is the journal's tag after the filing-status tag in both dialects, registered after the growth-model tag", () => {
    expect(TAGS.indexOf(TAG)).toBe(
      TAGS.indexOf("0040_v0113_filing_status") + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    const registry = Object.keys(MIGRATION_CONVERTERS);
    expect(registry.indexOf(TAG)).toBeGreaterThan(
      registry.indexOf("0035_v0113_growth_model"),
    );
    expect(tagConverters(TAG)).toEqual([MORE_STOCKS_MIX_CONVERTER]);
    expect(MORE_STOCKS_MIX_CONVERTER.runs).toBe("afterSql");
    expect("rowCounts" in MORE_STOCKS_MIX_CONVERTER).toBe(false);
  });

  it("holds the old mix as shipped, and writes the shipped file's rows at 65, 75 and 85", () => {
    const names = [
      "US Equities",
      "International Equities",
      "US Bonds",
      "TIPS",
      "Cash",
    ];
    const asMix = (byAge: Readonly<Record<number, readonly number[]>>) =>
      Object.fromEntries(
        Object.entries(byAge).map(([age, shares]) => [
          age,
          Object.fromEntries(names.map((n, i) => [n, shares[i]])),
        ]),
      );
    expect(asMix(OLD_MORE_STOCKS_MIX)).toEqual(OLD_MIX);
    expect(shippedMix()).toEqual({
      ...OLD_MIX,
      ...asMix(NEW_MORE_STOCKS_AGES),
    });
  });

  describe.each([
    ["as the seed stores it, allocations as text", { text: true }],
    ["allocations as numbers", { text: false }],
    ["every class listed, as a Settings save stores it", { everyClass: true }],
  ])("an untouched install (%s)", (_, options) => {
    it("takes the shipped mix, Balanced stays, and a replay, twice, writes nothing", () => {
      const tables = expectRestoreReplaySafe(
        MORE_STOCKS_MIX_CONVERTER,
        presetTables(OLD_MIX, options),
      );
      const after = rows(tables, "mc_preset_glide_paths");
      expect(storedMix(after)).toEqual(withoutZeros(shippedMix()));
      expect(storedMix(after, 2)).toEqual(withoutZeros(BALANCED));
      // Only the 15 rows at 65, 75 and 85 changed; no row was added or removed.
      const before = rows(
        presetTables(OLD_MIX, options),
        "mc_preset_glide_paths",
      );
      expect(after).toHaveLength(before.length);
      const moved = after.filter(
        (r, i) => r["allocation"] !== before[i]!["allocation"],
      );
      expect(moved.map((r) => r["age"]).sort()).toEqual(
        [65, 75, 85].flatMap((age) => Array(5).fill(age)),
      );
    });
  });

  it.each(EDITED)("an edited install (%s) stays as stored", (_, mix) => {
    const tables = presetTables(mix);
    const r = MORE_STOCKS_MIX_CONVERTER.convert(tables);
    expect(r.updates).toEqual([]);
    expect(r.notes).toEqual([
      "More stocks glide path rows changed: 0 (not the old shipped mix)",
    ]);
  });

  it("a renamed class reads as an edit, as Settings reads it", () => {
    const tables = presetTables(OLD_MIX);
    tables["asset_class_params"] = CLASSES.map((c) =>
      c.id === 1 ? { ...c, name: "Invented stocks" } : { ...c },
    );
    expect(MORE_STOCKS_MIX_CONVERTER.convert(tables).updates).toEqual([]);
  });

  it("writes nothing with no More stocks rows, or no preset tables", () => {
    const none = presetTables(OLD_MIX);
    none["mc_presets"] = none["mc_presets"]!.filter(
      (p) => p["key"] !== "aggressive",
    );
    expect(MORE_STOCKS_MIX_CONVERTER.convert(none)).toEqual({
      updates: [],
      notes: ["More stocks glide path rows changed: 0 (none stored)"],
    });
    expect(MORE_STOCKS_MIX_CONVERTER.convert({}).updates).toEqual([]);
  });

  // Backups from v0.10, v0.11 and v0.12: the growth-model tag runs first and compares the saved
  // Benchmarks mix with the old More stocks rows, then this tag moves them.
  it.each([
    ["0017_v0102_match_value", "sqlite"],
    ["0024_v0111_spouse_link", "sqlite"],
    ["0032_v0112_part_d", "sqlite"],
    ["0017_v0102_match_value", "postgres"],
    ["0032_v0112_part_d", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with the shipped More stocks mix",
    (from, dialect) => {
      const benchmarks = Object.entries(OLD_MIX).map(([age, shares]) => ({
        age: Number(age),
        allocations: Object.fromEntries(
          CLASSES.filter((c) => c.name in shares).map((c) => [
            String(c.id),
            shares[c.name],
          ]),
        ),
      }));
      const value = (v: unknown) =>
        dialect === "sqlite" ? JSON.stringify(v) : v;
      const source: Record<string, unknown[]> = {
        ...presetTables(OLD_MIX),
        app_settings: [
          { id: 1, key: "simulation_preset", value: value("aggressive") },
          { id: 2, key: "current_glide_path", value: value(benchmarks) },
        ],
        retirement_profiles: [{ id: 1, name: "Profile 1" }],
      };
      const { tables } = transformFromSource(
        source,
        { from, to: TAGS.at(-1)! },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      expect(storedMix(rows(tables, "mc_preset_glide_paths"))).toEqual(
        withoutZeros(shippedMix()),
      );
      expect(rows(tables, "retirement_profiles")[0]!["glide_path"]).toBe(
        "aggressive",
      );
      // The saved Benchmarks mix equalled More stocks when the growth-model tag compared them.
      expect(
        rows(tables, "app_settings").some(
          (s) => s["key"] === GROWTH_MODEL_MERGE_KEY,
        ),
      ).toBe(false);
    },
  );
});
