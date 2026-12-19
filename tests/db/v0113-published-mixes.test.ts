/**
 * The published mixes tag (v0113-published-mixes.ts) as the restore step runs it: a built-in whose
 * rows hold a mix Ledgr shipped loses them; any other rows stay; nothing moves while a class the
 * published mixes need is gone; a replay writes nothing. Invented installs only
 * (more-stocks-mix-cases.ts).
 */
import { describe, it, expect } from "vitest";
import {
  PUBLISHED_MIXES_CONVERTER,
  PUBLISHED_MIXES_TAG,
  SHIPPED_MIXES,
} from "@/lib/db/migrate/v0113-published-mixes";
import {
  MIGRATION_CONVERTERS,
  tagConverters,
} from "@/lib/db/migrate/migration-converters";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  BALANCED,
  CLASSES,
  EDITED,
  FEWER,
  NEW_MIX,
  OLD_MIX,
  PRESETS,
  presetRows,
  storedMix,
  withoutZeros,
  type Mix,
} from "./more-stocks-mix-cases";

type Row = Record<string, unknown>;

/** A backup's preset tables, each built-in holding a mix (none: no rows). */
function tablesOf(
  mixes: { more?: Mix; balanced?: Mix; fewer?: Mix },
  options: { everyClass?: boolean; text?: boolean } = {},
): Record<string, Row[]> {
  const rows: Row[] = [];
  for (const [i, mix] of [mixes.more, mixes.balanced, mixes.fewer].entries())
    if (mix)
      rows.push(
        ...presetRows(i + 1, mix, { ...options, firstId: rows.length + 1 }),
      );
  return {
    asset_class_params: CLASSES.map((c) => ({ ...c, is_active: 1 })),
    mc_presets: PRESETS.map((p) => ({ ...p })),
    mc_preset_glide_paths: rows,
  };
}

const convert = (tables: Record<string, Row[]>) =>
  expectRestoreReplaySafe(PUBLISHED_MIXES_CONVERTER, tables)[
    "mc_preset_glide_paths"
  ] as Row[];

describe("the published mixes tag", () => {
  it("is a journal tag in both dialects, after the More stocks mix tag, and only deletes glide path rows", () => {
    const tags = pgJournal.entries.map((e) => e.tag);
    expect(tags.indexOf(PUBLISHED_MIXES_TAG)).toBeGreaterThan(
      tags.indexOf("0041_v0113_more_stocks_mix"),
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(tags);
    const registry = Object.keys(MIGRATION_CONVERTERS);
    expect(registry.indexOf(PUBLISHED_MIXES_TAG)).toBeGreaterThan(
      registry.indexOf("0041_v0113_more_stocks_mix"),
    );
    expect(tagConverters(PUBLISHED_MIXES_TAG)).toEqual([
      PUBLISHED_MIXES_CONVERTER,
    ]);
    expect(PUBLISHED_MIXES_CONVERTER.rowCounts).toEqual({
      shrinks: ["mc_preset_glide_paths"],
    });
  });

  it("needs exactly the classes the shipped file's published mixes name", () => {
    const named = readSimulationPresetsFile().built_in_mixes.flatMap((m) => [
      ...Object.keys(m.path.stockSplit),
      ...Object.keys(m.path.bondSplit),
      m.path.tipsClass,
    ]);
    const without = (name: string) => {
      const tables = tablesOf({ balanced: BALANCED });
      tables["asset_class_params"] = tables["asset_class_params"]!.map((c) =>
        c["name"] === name ? { ...c, is_active: 0 } : c,
      );
      return PUBLISHED_MIXES_CONVERTER.convert(tables).deletes.length;
    };
    const needed = CLASSES.map((c) => c.name).filter((n) => without(n) === 0);
    expect(new Set(needed)).toEqual(new Set(named));
    expect(Object.keys(SHIPPED_MIXES)).toEqual(PRESETS.map((p) => p.key));
  });

  it.each([
    ["as v0.11.2 shipped them", OLD_MIX],
    ["with the More stocks the earlier tag writes", NEW_MIX],
  ])("takes away all three built-ins' rows (%s)", (_, more) => {
    for (const options of [{}, { text: false }, { everyClass: true }])
      expect(
        convert(tablesOf({ more, balanced: BALANCED, fewer: FEWER }, options)),
      ).toEqual([]);
  });

  it.each(EDITED)(
    "keeps a household's own version (%s) beside two that go",
    (_, mix) => {
      const left = convert(
        tablesOf({ more: mix, balanced: BALANCED, fewer: FEWER }),
      );
      expect(storedMix(left)).toEqual(withoutZeros(mix));
      expect(left.every((r) => r["preset_id"] === 1)).toBe(true);
    },
  );

  it("keeps a built-in that holds another built-in's shipped mix: someone typed it", () => {
    expect(storedMix(convert(tablesOf({ more: BALANCED })))).toEqual(
      withoutZeros(BALANCED),
    );
  });

  it.each([
    ["gone", (c: Row) => c["name"] === "International Bonds", true],
    ["turned off", (c: Row) => c["name"] === "International Bonds", false],
  ])(
    "moves nothing while International Bonds is %s: today's mixes run without it",
    (_, isIt, gone) => {
      const tables = tablesOf({ more: NEW_MIX, balanced: BALANCED });
      tables["asset_class_params"] = tables["asset_class_params"]!.flatMap(
        (c) => (!isIt(c) ? [c] : gone ? [] : [{ ...c, is_active: 0 }]),
      );
      const before = structuredClone(tables["mc_preset_glide_paths"]);
      expect(convert(tables)).toEqual(before);
    },
  );

  it("writes nothing with no rows or no tables", () => {
    expect(convert(tablesOf({}))).toEqual([]);
    expect(PUBLISHED_MIXES_CONVERTER.convert({}).deletes).toEqual([]);
  });
});
