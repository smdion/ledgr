/**
 * The return source tag (v0114-return-source.ts) as the restore step runs it: the classes still
 * at Vanguard's forecast as Ledgr shipped it become today's shipped rows (market history, above
 * inflation); a household's own figures stay as stored; a replay writes nothing.
 */
import { describe, it, expect } from "vitest";
import { RETURN_SOURCE_CONVERTER } from "@/lib/db/migrate/v0114-return-source";
import { INTL_HISTORY_CONVERTER } from "@/lib/db/migrate/v012-intl-history";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import { shippedView, storedView } from "./asset-class-source-cases";

const TAG = "0008_v0114_return_source";
const TAGS = pgJournal.entries.map((e) => e.tag);
const FILE = readSimulationPresetsFile();
const VANGUARD =
  "Vanguard Capital Markets Model, 30-year forecasts, October 31, 2026";

/** The six classes as v0.11.4 before the tag shipped them: Vanguard's forecast, compounded. */
function vanguardRows(): Record<string, unknown>[] {
  const figures: [string, string, number][] = [
    ["US Equities", "0.060000", 0.168],
    ["International Equities", "0.073000", 0.207],
    ["US Bonds", "0.048000", 0.064],
    ["International Bonds", "0.044000", 0.054],
    ["TIPS", "0.037000", 0.051],
    ["Cash", "0.033000", 0.015],
  ];
  return figures.map(([name, mean, deviation], i) => ({
    id: i + 1,
    name,
    mean_return: mean,
    std_dev: deviation,
    sort_order: i + 1,
    is_active: true,
    source: VANGUARD,
    first_year: null,
    last_year: null,
    kind: "compounded",
  }));
}

const view = (t: Record<string, unknown[]>) =>
  storedView(t["asset_class_params"] as Record<string, unknown>[]);
const backup = (rows: Record<string, unknown>[]) => ({
  asset_class_params: rows,
});

describe("the return source tag", () => {
  it("is the journal's tag in both dialects, its converter after the SQL", () => {
    expect(TAGS).toContain(TAG);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([RETURN_SOURCE_CONVERTER]);
  });

  it("Vanguard's shipped rows become today's shipped rows with the international history tag after it, and a replay writes nothing", () => {
    const got = expectRestoreReplaySafe(
      [RETURN_SOURCE_CONVERTER, INTL_HISTORY_CONVERTER],
      backup(vanguardRows()),
    );
    expect(view(got)).toEqual(shippedView(FILE));
    expect(
      RETURN_SOURCE_CONVERTER.convert(backup(vanguardRows())).notes,
    ).toEqual([
      "6 asset classes moved from Vanguard's forecast to market history, 1961 to 2026, as growth above inflation",
    ]);
  });

  it("a household's own figures stay as stored, read as growth above inflation", () => {
    const rows = vanguardRows();
    Object.assign(rows[0]!, { mean_return: "0.070000" });
    Object.assign(rows[5]!, { source: null, mean_return: "0.033000" });
    rows.push({
      id: 7,
      name: "Invented Real Estate",
      mean_return: "0.070000",
      std_dev: 0.18,
      sort_order: 7,
      is_active: true,
      source: null,
      first_year: null,
      last_year: null,
      kind: "compounded",
    });
    const { updates } = RETURN_SOURCE_CONVERTER.convert(backup(rows));
    expect(updates.map((u) => u.id)).toEqual([2, 3, 4, 5]);
  });

  it("writes nothing to an install with no classes", () => {
    expect(RETURN_SOURCE_CONVERTER.convert(backup([]))).toEqual({
      updates: [],
      notes: [],
    });
  });

  it("a backup from before the tag restores with today's shipped rows", () => {
    const before = TAGS[TAGS.indexOf(TAG) - 1]!;
    const { tables } = transformBackupToCurrentSchema(
      backup(vanguardRows()),
      before,
      TAGS.at(-1)!,
    );
    expect(view(tables)).toEqual(shippedView(FILE));
  });
});
