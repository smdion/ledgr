/**
 * The Vanguard returns tag (v0113-vanguard-returns.ts) as the restore step runs it: the rows
 * Ledgr wrote become today's shipped rows; a household's own figures stay and lose a source
 * that isn't theirs; a replay writes nothing.
 */
import { describe, it, expect } from "vitest";
import { VANGUARD_RETURNS_CONVERTER } from "@/lib/db/migrate/v0113-vanguard-returns";
import { RETURN_SOURCE_CONVERTER } from "@/lib/db/migrate/v0114-return-source";
import { INTL_HISTORY_CONVERTER } from "@/lib/db/migrate/v012-intl-history";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  shippedBeforeTag,
  shippedView,
  storedView,
} from "./asset-class-source-cases";
import { TAG, editedRows, ledgrRows } from "./vanguard-returns-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);
const FILE = readSimulationPresetsFile();
const CONVERTERS = [VANGUARD_RETURNS_CONVERTER];

const view = (t: Record<string, unknown[]>) =>
  storedView(t["asset_class_params"] as Record<string, unknown>[]);
const backup = (rows: Record<string, unknown>[]) => ({
  asset_class_params: rows,
});
const notes = (rows: Record<string, unknown>[]) =>
  VANGUARD_RETURNS_CONVERTER.convert(backup(rows)).notes;

describe("the Vanguard returns tag", () => {
  it("is the journal's tag in both dialects, its converter after the SQL", () => {
    expect(TAGS).toContain(TAG);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual(CONVERTERS);
  });

  it("the rows Ledgr wrote become today's shipped rows with the later class tags after it, and a replay writes nothing", () => {
    const withNext = [
      ...CONVERTERS,
      RETURN_SOURCE_CONVERTER,
      INTL_HISTORY_CONVERTER,
    ];
    expect(
      view(expectRestoreReplaySafe(withNext, backup(ledgrRows()))),
    ).toEqual(shippedView(FILE));
    expect(notes(ledgrRows())).toEqual([
      "6 asset classes moved to Vanguard's 30-year forecasts; 0 hold their own figures and keep them",
    ]);
  });

  it("a household's own figure and an added class stay, with no source", () => {
    const got = view(expectRestoreReplaySafe(CONVERTERS, backup(editedRows())));
    const own = { source: null, first_year: null, last_year: null };
    expect(got.find((c) => c.name === "Cash")).toEqual({
      name: "Cash",
      mean_return: 0.03,
      std_dev: 0.02,
      kind: "arithmetic",
      ...own,
    });
    expect(got.find((c) => c.name === "Invented Real Estate")).toEqual({
      name: "Invented Real Estate",
      mean_return: 0.07,
      std_dev: 0.18,
      kind: "arithmetic",
      ...own,
    });
    expect(notes(editedRows())).toEqual([
      "5 asset classes moved to Vanguard's 30-year forecasts; 2 hold their own figures and keep them (ids 6, 7)",
    ]);
  });

  it("a stock row typed as 10% and 16% after tag 0042 is the household's own", () => {
    const rows = ledgrRows();
    Object.assign(rows[0]!, { mean_return: "0.1", std_dev: 0.16 });
    const { updates } = VANGUARD_RETURNS_CONVERTER.convert(backup(rows));
    expect(updates.find((u) => u.id === 1)!.set).toEqual({
      source: null,
      first_year: null,
      last_year: null,
    });
  });

  it("a v0.11.2 backup, which holds 10% and 16%, restores with today's shipped rows", () => {
    const { tables } = transformBackupToCurrentSchema(
      backup(shippedBeforeTag().map((c, i) => ({ id: i + 1, ...c }))),
      "0032_v0112_part_d",
      TAGS.at(-1)!,
    );
    expect(view(tables)).toEqual(shippedView(FILE));
  });
});
