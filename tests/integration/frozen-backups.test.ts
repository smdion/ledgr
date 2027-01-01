/**
 * Backups written by released versions, restored by this one.
 *
 * tests/fixtures/frozen-backups/<version>.json.gz is the backup each
 * release wrote for the dual-income-family demo household (invented data):
 * that release's own demo seed, into a database its own migrations built,
 * exported by its own exportBackup, on SQLite, with the clock at
 * 2026-06-15. `<version>-postgres` is the same on PostgreSQL. They are
 * frozen: never regenerated, never edited. They start at v0.12.8, the
 * oldest backup this version opens, and a new release adds its file.
 *
 * Each must import without an error, keep every household row it held by
 * id, and leave a household the main pages compute without an error or a
 * NaN, to the figures `frozen-backups/figures.json` pins for it (numbers
 * only, as the router baseline pins them: tests/baseline/numbers.ts), each
 * procedure's as one digest to keep the file small. A file with no entry
 * prints its digests (FROZEN_FIGURES) to record. The household is the same
 * in every file, so every one must restore to the rows the newest restores
 * to.
 *
 * Any other backup or saved version is refused, and nothing is changed.
 * On SQLite, or on PostgreSQL with LEDGR_ROUTER_DIALECT=postgres.
 */
import "../routers/setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { createTestCaller } from "../routers/setup-app";
import { flatten, numberTree } from "../baseline/numbers";
import { admin } from "../fixtures/restore-callers";
import {
  createVersion,
  exportBackup,
  importBackup,
  restoreVersion,
} from "@/lib/db/backup/version-logic";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import { BackupRefusal } from "@/lib/db/backup/backup-refusal";
import { execRaw } from "@/lib/db/compat";

const DIR = path.resolve("tests/fixtures/frozen-backups");

/** `v0.12.8` or `v0.12.8-postgres`, oldest first. */
function byVersion(a: string, b: string): number {
  const n = (v: string) => v.slice(1).split("-")[0]!.split(".").map(Number);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return b.localeCompare(a);
}

const FILES = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json.gz"))
  .map((f) => f.replace(/\.json\.gz$/, ""))
  .sort(byVersion);

/** File → procedure → digest of its numbers. */
const FIGURES = JSON.parse(
  fs.readFileSync(path.join(DIR, "figures.json"), "utf8"),
) as Record<string, Record<string, string>>;

/** A digest of a result's numbers, path by path. */
const digestOf = (value: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(flatten(numberTree(value))))
    .digest("hex")
    .slice(0, 16);

function frozen(file: string): BackupData {
  const gz = fs.readFileSync(path.join(DIR, `${file}.json.gz`));
  return JSON.parse(gunzipSync(gz).toString("utf8")) as BackupData;
}

/** The household's own tables: every row comes back with its id. */
const HOUSEHOLD_TABLES = [
  "people",
  "jobs",
  "budget_profiles",
  "budget_items",
  "savings_goals",
  "savings_goal_profile_allocations",
  "savings_monthly",
  "salary_profiles",
  "contribution_profiles",
  "contribution_accounts",
  "retirement_settings",
  "performance_accounts",
  "performance_history",
  "account_performance",
  "portfolio_snapshots",
  "portfolio_accounts",
  "homes",
  "mortgage_loans",
  "net_worth_annual",
  "other_asset_items",
  "home_improvement_items",
  "property_taxes",
] as const;

type Row = Record<string, unknown>;
/** File → its restored household tables. */
const restored = new Map<string, Record<string, unknown[]>>();

/** A value whichever database wrote it: PostgreSQL pads a decimal's zeros
 *  ("8000.00"), and SQLite stores JSON as text, a true as 1. */
function plain(value: unknown): unknown {
  if (typeof value === "boolean") return Number(value);
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** A table's rows without timestamps (the seeds wrote the generating clock). */
const comparable = (rows: unknown[]) =>
  rows.map((r) =>
    Object.fromEntries(
      Object.entries(r as Row)
        .filter(([k]) => !k.endsWith("_at"))
        .map(([k, v]) => [k, plain(v)]),
    ),
  );

const ids = (rows: unknown[] | undefined) =>
  (rows ?? []).map((r) => Number((r as Row)["id"])).sort((a, b) => a - b);

/** Paths to every NaN in a result: a figure no page can show. */
function nanPaths(value: unknown, at = "$"): string[] {
  if (typeof value === "number") return Number.isNaN(value) ? [at] : [];
  if (Array.isArray(value))
    return value.flatMap((item, i) => nanPaths(item, `${at}[${i}]`));
  if (value && typeof value === "object" && !(value instanceof Date))
    return Object.entries(value).flatMap(([k, v]) => nanPaths(v, `${at}.${k}`));
  return [];
}

type TestApp = Awaited<ReturnType<typeof createTestCaller>>;
type Caller = TestApp["caller"];

/** Each main page's first read. */
const READS: [string, (c: Caller) => Promise<unknown>][] = [
  ["paycheck.computeSummary", (c) => c.paycheck.computeSummary()],
  ["contribution.computeSummary", (c) => c.contribution.computeSummary()],
  ["budget.computeActiveSummary", (c) => c.budget.computeActiveSummary()],
  ["savings.computeSummary", (c) => c.savings.computeSummary()],
  ["netWorth.computeSummary", (c) => c.netWorth.computeSummary()],
  ["performance.computeSummary", (c) => c.performance.computeSummary()],
  ["mortgage.computeActiveSummary", (c) => c.mortgage.computeActiveSummary()],
  ["projection.computeProjection", (c) => c.projection.computeProjection({})],
];

beforeEach(() => {
  vi.useFakeTimers({
    now: new Date("2026-06-15T12:00:00.000Z"),
    toFake: ["Date"],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("frozen backups from released versions", () => {
  it("holds v0.12.8's backup from each database, then one a release", () => {
    expect(FILES.slice(0, 2)).toEqual(["v0.12.8-postgres", "v0.12.8"]);
    // A release adds its file: the newest is the newest dated CHANGELOG release.
    const released = fs
      .readFileSync("CHANGELOG.md", "utf8")
      .match(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/m);
    expect(FILES.at(-1)).toBe(`v${released![1]}`);
    for (const file of FILES)
      expect([file, frozen(file).sourceDialect]).toEqual([
        file,
        file.endsWith("-postgres") ? "postgres" : "sqlite",
      ]);
  });

  it.each(FILES)(
    "%s restores, keeps every household row, and the pages compute",
    async (file) => {
      const backup = frozen(file);
      const { caller, rawDb, cleanup } = await createTestCaller();
      try {
        const result = await importBackup(
          rawDb,
          structuredClone(backup),
          admin,
        );
        expect(result.restoredRows).toBeGreaterThan(0);

        const { tables } = await exportBackup(rawDb);
        for (const table of HOUSEHOLD_TABLES)
          expect([table, ids(tables[table])]).toEqual([
            table,
            ids(backup.tables[table]),
          ]);
        expect(ids(backup.tables["people"]).length).toBeGreaterThan(0);
        restored.set(
          file,
          Object.fromEntries(HOUSEHOLD_TABLES.map((t) => [t, tables[t] ?? []])),
        );
        // A backup holds each profile's growth choice, so nothing is asked.
        const { profiles } = await caller.growthModel.listUnanswered();
        expect(profiles).toEqual([]);

        const figures: Record<string, string> = {};
        for (const [name, read] of READS) {
          const value = await read(caller);
          expect([name, nanPaths(value)]).toEqual([name, []]);
          figures[name] = digestOf(value);
        }
        // A new release's file: its digests, to record in figures.json.
        if (!FIGURES[file])
          console.log(`FROZEN_FIGURES ${JSON.stringify({ [file]: figures })}`);
        // One comparison, so every moved digest shows, not only the first.
        const want = READS.map(([name]) => [name, FIGURES[file]?.[name]]);
        expect([file, figures]).toEqual([file, Object.fromEntries(want)]);
      } finally {
        cleanup();
      }
    },
    60_000,
  );

  it("every file restores to the newest one's rows", () => {
    const newest = restored.get(FILES.at(-1)!)!;
    expect([...restored.keys()]).toEqual(FILES);
    for (const file of FILES)
      for (const table of HOUSEHOLD_TABLES)
        expect([file, table, comparable(restored.get(file)![table]!)]).toEqual([
          file,
          table,
          comparable(newest[table]!),
        ]);
  });
});

/** Labels of no backup this version opens: v0.12.7's, v0.8.15's, and one it never heard of. */
const REFUSED = [
  "0020_v0126_portfolio_brokerage_only",
  "0012_v0814_perf_annotations",
  "0002_v099_from_the_future",
];

describe("backups and saved versions it refuses, with nothing changed", () => {
  let app: TestApp;
  beforeEach(async () => {
    app = await createTestCaller();
    await importBackup(app.rawDb, frozen("v0.12.8"), admin);
  });
  afterEach(() => app.cleanup());

  async function refused(run: Promise<unknown>, before: BackupData) {
    const error = await run.then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(BackupRefusal);
    expect((await exportBackup(app.rawDb)).tables).toEqual(before.tables);
    return (error as Error).message;
  }

  it.each(REFUSED)("a backup labelled %s", async (schemaVersion) => {
    const before = await exportBackup(app.rawDb);
    const backup = { ...frozen("v0.12.8"), schemaVersion };
    expect(await refused(importBackup(app.rawDb, backup, admin), before)).toBe(
      "This Ledgr can't open this backup. It opens only backups made by v0.12.8 or a later version, up to its own. If the backup is older: start v0.12.8 on an empty database, import the backup there, then upgrade that database to this version. If v0.12.8 can't open it either, a newer Ledgr made it: import it with that version. Nothing has been changed.",
    );
  });

  it("a saved version v0.12.8 couldn't convert, naming its original's file; one from v0.12.8 restores", async () => {
    const version = await createVersion(app.rawDb, {
      name: "Before the move",
      type: "manual",
      createdBy: admin,
    });
    const label = (tag: string) =>
      execRaw(
        app.rawDb,
        sql`UPDATE state_versions SET schema_version = ${tag} WHERE id = ${version.id}`,
      );
    await label(REFUSED[0]!);
    const before = await exportBackup(app.rawDb);
    expect(
      await refused(restoreVersion(app.rawDb, version.id, admin), before),
    ).toBe(
      `This saved version is in an older form that this Ledgr can't open. When v0.12.8 started, it put the original in the backup folder, as a file that begins with "saved-version-${version.id}-". Import that file with v0.12.8 on an empty database. Nothing has been changed.`,
    );
    await label("0033_v0128_bridge");
    const { restoredRows } = await restoreVersion(app.rawDb, version.id, admin);
    expect(restoredRows).toBeGreaterThan(0);
  });
});
