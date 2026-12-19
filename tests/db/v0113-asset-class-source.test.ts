/**
 * The asset-class source tag (v0113-asset-class-source.ts) as the restore
 * step runs it: the class rows as shipped before the tag become today's
 * shipped rows (the sourced stock row, every class's source, years and
 * kind); a household's own figures and an added class keep them and are
 * named; a replay writes nothing.
 */
import { describe, it, expect } from "vitest";
import {
  ASSET_CLASS_SOURCE_CONVERTER,
  ASSET_CLASS_SOURCE_TAG,
} from "@/lib/db/migrate/v0113-asset-class-source";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  EDITED_NOTES,
  HOUSEHOLD_EDITS,
  SHIPPED_NOTES,
  TAG,
  shippedBeforeTag,
  shippedView,
  storedView,
} from "./asset-class-source-cases";
import { ledgrRows } from "./vanguard-returns-cases";

type Tables = Record<string, Record<string, unknown>[]>;
const TAGS = pgJournal.entries.map((e) => e.tag);
const FILE = readSimulationPresetsFile();
const CONVERTERS = [ASSET_CLASS_SOURCE_CONVERTER];

/** A decimal in one of the forms a stored row or a backup gives it: a
 *  number, PostgreSQL's "0.100000" or SQLite's "0.1". */
const form = (n: number, i: number) => [n, n.toFixed(6), String(n)][i % 3]!;

/** A backup's class rows as shipped before the tag; with `edits`, the
 *  household's edits on top. */
function backup(edits = false): Tables {
  const tables: Tables = {
    asset_class_params: shippedBeforeTag().map((c, i) => ({
      id: i + 1,
      ...c,
      mean_return: form(c.mean_return, i),
      std_dev: form(c.std_dev, i + 1),
    })),
  };
  if (!edits) return tables;
  const classes = tables["asset_class_params"]!;
  classes.find((c) => c["name"] === "Cash")!["std_dev"] =
    HOUSEHOLD_EDITS.cashStdDev;
  classes.push({ ...HOUSEHOLD_EDITS.addedClass });
  return tables;
}

const view = (t: Record<string, unknown[]>) =>
  storedView(t["asset_class_params"] as Record<string, unknown>[]);
const notes = (t: Tables) => CONVERTERS.flatMap((c) => c.convert(t).notes);

describe("the asset-class source tag", () => {
  it("is a journal tag after the More stocks mix tag in both dialects, its converter after the SQL", () => {
    expect(ASSET_CLASS_SOURCE_TAG).toBe(TAG);
    expect(TAGS.indexOf(TAG)).toBeGreaterThan(
      TAGS.indexOf("0041_v0113_more_stocks_mix"),
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual(CONVERTERS);
    for (const c of CONVERTERS) expect(c.runs).toBe("afterSql");
  });

  it("an upgraded install's old shipped rows take a source and a kind, and a replay writes nothing", () => {
    const tables = expectRestoreReplaySafe(CONVERTERS, backup());
    expect(view(tables)).toEqual(storedView(ledgrRows()));
    expect(notes(backup())).toEqual(SHIPPED_NOTES);
  });

  it("a household's own figures and an added class keep them, with a kind and no source, named in the notes", () => {
    const tables = expectRestoreReplaySafe(CONVERTERS, backup(true));
    const got = view(tables);
    const want = storedView(ledgrRows());
    const byName = (name: string) => got.find((c) => c.name === name);
    expect(byName("Cash")).toEqual({
      ...want.find((c) => c.name === "Cash"),
      std_dev: 0.02,
      source: null,
    });
    expect(byName(HOUSEHOLD_EDITS.addedClass.name)).toEqual({
      name: HOUSEHOLD_EDITS.addedClass.name,
      mean_return: 0.07,
      std_dev: 0.18,
      source: null,
      first_year: null,
      last_year: null,
      kind: "arithmetic",
    });
    expect(byName("US Equities")).toEqual(
      want.find((c) => c.name === "US Equities"),
    );
    expect(notes(backup(true))).toEqual(EDITED_NOTES);
  });

  it("a stock row with its own figures keeps them, with a kind and no source", () => {
    const tables = backup();
    Object.assign(tables["asset_class_params"]![0]!, {
      mean_return: "0.090000",
      std_dev: 0.15,
    });
    const r = ASSET_CLASS_SOURCE_CONVERTER.convert(tables);
    expect(r.updates.find((u) => u.id === 1)).toEqual({
      table: "asset_class_params",
      id: 1,
      set: { kind: "arithmetic" },
    });
    expect(r.notes).toEqual([
      "6 asset classes given a kind, 0 stock row re-sourced; 1 hold figures other than the old shipped ones and keep them with no source (ids 1)",
    ]);
  });

  it("rows that already have a kind write nothing", () => {
    const tables = backup();
    for (const c of tables["asset_class_params"]!) c["kind"] = "arithmetic";
    expect(ASSET_CLASS_SOURCE_CONVERTER.convert(tables).updates).toEqual([]);
  });

  it("a backup from before the tag restores with today's shipped rows", () => {
    const before = TAGS[TAGS.indexOf(TAG) - 1]!;
    const { tables } = transformBackupToCurrentSchema(
      backup(),
      before,
      TAGS.at(-1)!,
    );
    expect(view(tables)).toEqual(shippedView(FILE));
  });
});
