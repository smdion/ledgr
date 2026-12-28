/**
 * The correlation source tag (v0114-correlation-source.ts) as the restore step and SQLite run it:
 * a pair still at Ledgr's old estimate takes the new value, a pair set on the install stays, and
 * a replay writes nothing. The real migrator runs it on both databases in v0114-squash-cases.ts.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { CORRELATION_SOURCE_CONVERTER } from "@/lib/db/migrate/v0114-correlation-source";
import { INTL_HISTORY_CONVERTER } from "@/lib/db/migrate/v012-intl-history";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { exportBackup, importBackup } from "@/lib/db/backup/version-logic";
import * as schema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import { createTestCaller } from "../routers/setup-app";
import { admin } from "../fixtures/restore-callers";
import { openTestSqlite } from "../helpers/db-harness";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import {
  expectRestoreReplaySafe,
  expectSqliteReplaySafe,
} from "./converter-replay";
import {
  CORRELATION_ESTIMATE_SOURCE,
  CORRELATION_HISTORY_SOURCE,
} from "@/lib/config/class-correlations";
import {
  CASES,
  CLASSES,
  ESTIMATE,
  HISTORY,
  reading,
  SHIPPED_BEFORE,
  type Pair,
} from "./correlation-source-cases";

const TAG = pgJournal.entries.find((e) =>
  e.tag.endsWith("_correlation_source"),
)!.tag;
const HEAD = pgJournal.entries.at(-1)!.tag;

/** The tag with the international history tag after it, as a restore runs them. */
const WITH_NEXT = [CORRELATION_SOURCE_CONVERTER, INTL_HISTORY_CONVERTER];

const backup = (rows: readonly Pair[]): Record<string, unknown[]> => ({
  asset_class_params: structuredClone(CLASSES),
  asset_class_correlations: structuredClone(rows) as Pair[],
});

describe("the correlation source tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    expect(sqliteJournal.entries.map((e) => e.tag)).toContain(TAG);
    expect(tagConverters(TAG)).toEqual([CORRELATION_SOURCE_CONVERTER]);
  });

  it.each(CASES)("%s", (_, rows, after) => {
    const tables = expectRestoreReplaySafe(WITH_NEXT, backup(rows));
    expect(reading(tables["asset_class_correlations"]!)).toEqual(after);
  });

  it.each(CASES)("on SQLite: %s", (_, rows, after) => {
    const db = openTestSqlite();
    db.exec(
      "DELETE FROM asset_class_correlations; DELETE FROM asset_class_buckets; DELETE FROM asset_class_params;",
    );
    const addClass = db.prepare(
      "INSERT INTO asset_class_params (id, name, mean_return, std_dev) VALUES (@id, @name, @mean_return, @std_dev)",
    );
    for (const c of CLASSES) addClass.run(c);
    const add = db.prepare(
      "INSERT INTO asset_class_correlations (id, class_a_id, class_b_id, correlation) VALUES (@id, @class_a_id, @class_b_id, @correlation)",
    );
    for (const r of rows) add.run(r);
    expectSqliteReplaySafe(db, WITH_NEXT);
    expect(
      reading(db.prepare("SELECT * FROM asset_class_correlations").all()),
    ).toEqual(after);
    db.close();
  });

  it.each(
    (["sqlite", "postgres"] as const).flatMap((dialect) =>
      [
        "0004_v090_debts",
        "0048_v0113_vanguard_returns",
        "0006_v0114_property_tax_years",
      ].flatMap((from) =>
        CASES.map(([name, ...c]) => [from, dialect, name, ...c] as const),
      ),
    ),
  )("a backup from %s (%s): %s", (from, dialect, _, rows, after) => {
    const { tables } = transformFromSource(
      backup(rows),
      { from, to: HEAD },
      dialect,
      "2026-06-15T12:00:00.000Z",
    );
    expect(reading(tables["asset_class_correlations"]!)).toEqual(after);
  });

  it("marks a row with the sources the seed writes and the screen reads", () => {
    expect([HISTORY, ESTIMATE]).toEqual([
      CORRELATION_HISTORY_SOURCE,
      CORRELATION_ESTIMATE_SOURCE,
    ]);
  });

  it("logs counts and ids, never a value", () => {
    const notes = (rows: readonly Pair[]) =>
      CORRELATION_SOURCE_CONVERTER.convert(backup(rows)).notes;
    expect(notes(CASES[0]![1])).toEqual([
      "15 correlations now come from market history; 0 hold their own values and keep them",
    ]);
    expect(notes(CASES[2]![1])).toEqual([
      "every correlation keeps its value: the new ones contradict the 1 set on this install (ids 2)",
    ]);
    expect(notes([])).toEqual([]);
  });

  it("a pair set back to the old estimate after the upgrade survives a backup and restore", async () => {
    const { db, rawDb, cleanup } = await createTestCaller();
    try {
      const table = schema.assetClassCorrelations;
      const rows = () => db.select().from(table).orderBy(table.id).all();
      expect(rows()).toHaveLength(SHIPPED_BEFORE.length);
      for (const r of rows()) expect(r.source).toBe(HISTORY);
      const cash = rows().find((r) => r.correlation === "0.02")!;
      db.update(table)
        .set({ correlation: "0.000000" })
        .where(eq(table.id, cash.id))
        .run();
      const saved = rows();
      const file = JSON.parse(
        JSON.stringify(await exportBackup(rawDb, { asAdmin: true })),
      ) as Awaited<ReturnType<typeof exportBackup>>;
      await importBackup(rawDb, file, admin);
      expect(rows()).toEqual(saved);
    } finally {
      cleanup();
    }
  });
});
