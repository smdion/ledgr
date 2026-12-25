/**
 * The international history tag (v012-intl-history.ts) as the restore step and SQLite run it: the
 * classes and pairs still at v0.11.4's market-history figures take today's, figures set on the
 * install stay, a set the new pairs contradict keeps v0.11.4's as Ledgr's estimate, and a replay
 * writes nothing. The chain from a v0.11.3 backup runs in v0114-correlation-source.test.ts and,
 * through the real migrator, in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { INTL_HISTORY_CONVERTER } from "@/lib/db/migrate/v012-intl-history";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { CLASS_HISTORY } from "@/lib/config/class-history";
import { CLASS_CORRELATIONS } from "@/lib/config/class-correlations";
import { correlationSources } from "@/server/services/simulation/class-figures";
import { openTestSqlite } from "../helpers/db-harness";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import {
  expectRestoreReplaySafe,
  expectSqliteReplaySafe,
} from "./converter-replay";
import { shippedView, storedView } from "./asset-class-source-cases";
import {
  CLASSES,
  ESTIMATE,
  HISTORY,
  heldAtV0114,
  moved,
  OWN,
  reading,
  SHIPPED_V0114,
  type Pair,
} from "./correlation-source-cases";

const TAG = "0009_v012_intl_history";
const TAGS = pgJournal.entries.map((e) => e.tag);
const FILE = readSimulationPresetsFile();

/** The six classes as v0.11.4 shipped them, at the class ids the pair rows name. */
function classRows(): Record<string, unknown>[] {
  const figures: Record<string, [string, string]> = {
    "US Equities": ["0.066000", "0.167000"],
    "International Equities": ["0.024000", "0.176000"],
    "US Bonds": ["0.024000", "0.088000"],
    "International Bonds": ["0.016000", "0.055000"],
    TIPS: ["0.017000", "0.079000"],
    Cash: ["0.006000", "0.025000"],
  };
  return CLASSES.flatMap(({ id, name }) => {
    const f = figures[name];
    if (f === undefined) return [];
    return [
      {
        id,
        name,
        mean_return: f[0],
        std_dev: f[1],
        sort_order: id,
        is_active: true,
        source: HISTORY,
        first_year: 1961,
        last_year: 2026,
        kind: "compounded",
      },
    ];
  });
}

const backup = (
  pairs: readonly Pair[] = SHIPPED_V0114,
  classes = classRows(),
): Record<string, unknown[]> => ({
  asset_class_params: classes,
  asset_class_correlations: structuredClone(pairs) as Pair[],
});
const classView = (t: Record<string, unknown[]>) =>
  storedView(t["asset_class_params"] as Record<string, unknown>[]);
const pairView = (t: Record<string, unknown[]>) =>
  reading(t["asset_class_correlations"]!);
const withPair = (id: number, change: Partial<Pair>) =>
  SHIPPED_V0114.map((r) => (r.id === id ? { ...r, ...change } : r));

describe("the international history tag", () => {
  it("is the journal's tag in both dialects, its converter after the SQL", () => {
    expect(TAGS).toContain(TAG);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([INTL_HISTORY_CONVERTER]);
  });

  it("v0.11.4's shipped rows become today's shipped rows, and a replay writes nothing", () => {
    const got = expectRestoreReplaySafe([INTL_HISTORY_CONVERTER], backup());
    expect(classView(got)).toEqual(shippedView(FILE));
    expect(pairView(got)).toEqual(moved);
    expect(INTL_HISTORY_CONVERTER.convert(backup()).notes).toEqual([
      "2 asset classes take market history with international stocks from 1975; 0 hold other figures and keep them",
      "9 correlations take market history with international stocks from 1975; 0 hold other values and keep them",
    ]);
  });

  it("writes today's config: the figures it moves to are the ones Ledgr ships", () => {
    const got = expectRestoreReplaySafe([INTL_HISTORY_CONVERTER], backup());
    for (const c of classView(got)) {
      const shipped = CLASS_HISTORY[c.name as keyof typeof CLASS_HISTORY];
      expect([c.mean_return, c.std_dev]).toEqual([
        shipped.compounded,
        shipped.volatility,
      ]);
    }
    const nameOf = new Map(CLASSES.map((c) => [c.id, c.name]));
    for (const r of got["asset_class_correlations"] as Pair[]) {
      const names = [nameOf.get(r.class_a_id), nameOf.get(r.class_b_id)];
      const shipped = CLASS_CORRELATIONS.find(
        ([a, b]) => names.includes(a) && names.includes(b),
      )!;
      expect(Number(r.correlation)).toBe(shipped[2]);
    }
  });

  it("a class or pair holding other figures keeps them, and the notes name its id", () => {
    const classes = classRows();
    Object.assign(
      classes.find((c) => c["name"] === "TIPS")!,
      {
        mean_return: "0.030000",
      },
    );
    Object.assign(
      classes.find((c) => c["name"] === "International Equities")!,
      {
        source: null,
        mean_return: "0.024000",
      },
    );
    const pairs = withPair(12, { correlation: "0.100000" });
    const got = expectRestoreReplaySafe(
      [INTL_HISTORY_CONVERTER],
      backup(pairs, classes),
    );
    const tips = classView(got).find((c) => c.name === "TIPS")!;
    expect([tips.mean_return, tips.std_dev]).toEqual([0.03, 0.079]);
    const intl = classView(got).find(
      (c) => c.name === "International Equities",
    )!;
    expect([intl.mean_return, intl.std_dev, intl.source]).toEqual([
      0.024,
      0.176,
      null,
    ]);
    expect(pairView(got)).toEqual({ ...moved, 12: [0.1, HISTORY] });
    expect(
      INTL_HISTORY_CONVERTER.convert(backup(pairs, classes)).notes,
    ).toEqual([
      "0 asset classes take market history with international stocks from 1975; 1 hold other figures and keep them (ids 7)",
      "8 correlations take market history with international stocks from 1975; 1 hold other values and keep them (ids 12)",
    ]);
  });

  it("a pair the new values contradict keeps v0.11.4's set as Ledgr's estimate, and the screen calls only it the household's own", () => {
    const pairs = withPair(5, { correlation: "-0.200000", source: OWN });
    const got = expectRestoreReplaySafe(
      [INTL_HISTORY_CONVERTER],
      backup(pairs),
    );
    expect(pairView(got)).toEqual({ ...heldAtV0114, 5: [-0.2, OWN] });
    expect(classView(got)).toEqual(shippedView(FILE));
    expect(INTL_HISTORY_CONVERTER.convert(backup(pairs)).notes[1]).toBe(
      "8 correlations keep v0.11.4's values, marked as Ledgr's older estimate: the new ones contradict the other values on this install (ids 1, 3, 6, 7, 8, 10, 12, 14)",
    );
    const shown = correlationSources(
      (got["asset_class_correlations"] as Pair[]).map((r) => ({
        classAId: r.class_a_id,
        classBId: r.class_b_id,
        correlation: Number(r.correlation),
        source: r.source ?? null,
      })),
      CLASSES,
    );
    expect(shown).toEqual({
      history: "1961 to 2026",
      estimate: true,
      own: [["International Equities", "US Bonds"]],
    });
    expect(
      (got["asset_class_correlations"] as Pair[]).filter(
        (r) => r.source === ESTIMATE,
      ),
    ).toHaveLength(8);
  });

  it("on SQLite, v0.11.4's rows take today's, and a replay writes nothing", () => {
    const db = openTestSqlite();
    db.exec(
      "DELETE FROM asset_class_correlations; DELETE FROM asset_class_buckets; DELETE FROM asset_class_params;",
    );
    const addClass = db.prepare(
      "INSERT INTO asset_class_params (id, name, mean_return, std_dev, sort_order, is_active, source, first_year, last_year, kind) VALUES (@id, @name, @mean_return, @std_dev, @sort_order, 1, @source, @first_year, @last_year, @kind)",
    );
    for (const c of classRows()) addClass.run(c);
    const add = db.prepare(
      "INSERT INTO asset_class_correlations (id, class_a_id, class_b_id, correlation, source) VALUES (@id, @class_a_id, @class_b_id, @correlation, @source)",
    );
    for (const r of SHIPPED_V0114) add.run(r);
    expectSqliteReplaySafe(db, [INTL_HISTORY_CONVERTER]);
    expect(
      storedView(
        db.prepare("SELECT * FROM asset_class_params").all() as Record<
          string,
          unknown
        >[],
      ),
    ).toEqual(shippedView(FILE));
    expect(
      reading(db.prepare("SELECT * FROM asset_class_correlations").all()),
    ).toEqual(moved);
    db.close();
  });

  it("a backup from v0.11.4 restores with today's shipped rows", () => {
    const { tables } = transformBackupToCurrentSchema(
      backup(),
      "0008_v0114_return_source",
      TAGS.at(-1)!,
    );
    expect(classView(tables)).toEqual(shippedView(FILE));
    expect(pairView(tables)).toEqual(moved);
  });

  it("writes nothing to an install with no classes", () => {
    expect(INTL_HISTORY_CONVERTER.convert(backup([], []))).toEqual({
      updates: [],
      notes: [],
    });
  });
});
