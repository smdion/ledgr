/**
 * performanceTotals beside today's stored totals, on every household the suite has: the frozen
 * backups, the demo profiles, the recorded households as recorded and with two years closed, and
 * one whose closed year is then edited on screen. Each is converted (a backup by its restore, the
 * rest by the converter on SQLite); the worked-out rows then equal the Performance page's to the
 * cent, and the history rows written are the ones named here.
 *
 *   LEDGR_PERFORMANCE_TABLE=1 pnpm vitest run tests/integration/performance-totals.test.ts
 *
 * prints each household's comparison as a `@@performance <household> <json>` line.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { gunzipSync } from "node:zlib";
import { createTestCaller } from "../routers/setup-app";
import { admin } from "../fixtures/restore-callers";
import { HOUSEHOLDS } from "../baseline/households";
import { seedHousehold } from "../baseline/seed";
import { finalizeWrites, seedRecorded } from "../baseline/pin-runs";
import { tableRows } from "../baseline/table-rows";
import { BASELINE_NOW } from "../baseline/router-suite";
import { DEMO_PROFILES } from "@/lib/demo";
import type { DemoProfileSlug } from "@/lib/demo/slugs";
import { seedProfile } from "@/server/services/demo/demo-seed";
import { importBackup } from "@/lib/db/backup/version-logic";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import {
  MIGRATION_CONVERTERS,
  runConverterSqlite,
} from "@/lib/db/migrate/migration-converters";
import { differences } from "@/lib/db/migrate/v0128-history-rows";
import { PERFORMANCE_HISTORY_TAG } from "@/lib/db/migrate/v0128-performance-history";
import { comparePerformance } from "../helpers/performance-comparison";

type Opened = Awaited<ReturnType<typeof createTestCaller>>;

const PRINT = process.env.LEDGR_PERFORMANCE_TABLE === "1";
const BACKUPS = path.resolve("tests/fixtures/frozen-backups");

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("no network in this test"))),
  );
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Each demo's history rows: the years its Performance totals have no account records for, and
 *  recently-retired's lifetime from before its first year. */
const DEMO_HISTORY: Record<DemoProfileSlug, string[]> = {
  "dual-income-family": ["2023 401k/IRA", "2023 Brokerage"],
  "early-retirement": ["2023 401k/IRA"],
  "single-income": ["2023 401k/IRA"],
  "debt-payoff": ["2023 401k/IRA"],
  "recently-retired": ["2016 401k/IRA"],
};

const historyRows = (result: {
  history: { year: number; category: string }[];
}) => result.history.map((h) => `${h.year} ${h.category}`);

/** Runs `fill` on a new database, converts it unless a restore did, and compares the totals. */
async function compare(
  household: string,
  fill: (opened: Opened) => Promise<unknown>,
) {
  const opened = await createTestCaller();
  try {
    await fill(opened);
    runConverterSqlite(
      opened.sqlite,
      MIGRATION_CONVERTERS,
      PERFORMANCE_HISTORY_TAG,
      "afterSql",
    );
    const result = await comparePerformance(opened.rawDb, BASELINE_NOW);
    if (PRINT)
      console.log(
        `@@performance ${household} ${JSON.stringify({
          history: result.history,
          storedRows: result.stored.length,
          shownRows: result.shown.length,
          storedToAlone: differences(
            result.stored,
            result.alone.filter((r) => r.lifetime !== null),
          ),
          shownToAlone: differences(result.shown, result.alone),
          records: result.records.length,
          unsplit: result.unsplit,
          ...result.others,
        })}`,
      );
    return result;
  } finally {
    opened.cleanup();
  }
}

/** The worked-out rows are the page's: every row, figure, return and unsplit year. */
function expectSame(result: Awaited<ReturnType<typeof comparePerformance>>) {
  expect(result.differences).toEqual([]);
  expect(result.unsplit.worked).toEqual(result.unsplit.shown);
}

/** Empties every table, as a demo database starts. */
function empty({ sqlite }: Opened) {
  sqlite.pragma("foreign_keys = OFF");
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations'",
    )
    .all() as { name: string }[];
  for (const { name } of tables) sqlite.prepare(`DELETE FROM "${name}"`).run();
  sqlite.prepare("DELETE FROM sqlite_sequence").run();
  sqlite.pragma("foreign_keys = ON");
}

describe("frozen backups", () => {
  const releases = fs
    .readdirSync(BACKUPS)
    .filter((f) => f.endsWith(".json.gz"))
    .map((f) => f.replace(/\.json\.gz$/, ""));

  it.each(releases)(
    "%s",
    async (release) => {
      const backup = JSON.parse(
        gunzipSync(
          fs.readFileSync(path.join(BACKUPS, `${release}.json.gz`)),
        ).toString("utf8"),
      ) as BackupData;
      const result = await compare(`backup:${release}`, ({ rawDb }) =>
        importBackup(rawDb, backup, admin),
      );
      expectSame(result);
      // 2023 has no account records. Before v0.11.1 its Portfolio row was less than its category.
      expect([
        ["2023 401k/IRA", "2023 Portfolio"],
        ["2023 401k/IRA", "2023 Brokerage"],
      ]).toContainEqual(historyRows(result));
    },
    60_000,
  );
});

describe("demo profiles", () => {
  it.each(Object.values(DEMO_PROFILES).map((p) => [p.slug, p] as const))(
    "%s",
    async (slug, profile) => {
      const result = await compare(`demo:${slug}`, async (opened) => {
        empty(opened);
        await seedProfile(opened.rawDb, profile, new Date());
      });
      expectSame(result);
      expect(historyRows(result)).toEqual(DEMO_HISTORY[slug]);
    },
    60_000,
  );
});

describe("recorded households", () => {
  it.each(HOUSEHOLDS.map((h) => [h.key, h] as const))(
    "%s, as recorded and with 2025 and 2026 closed: no history row",
    async (key, household) => {
      const recorded = await compare(`recorded:${key}`, ({ caller }) =>
        seedRecorded(caller, household),
      );
      expectSame(recorded);
      expect(recorded.history).toEqual([]);

      const closed = await compare(`closed:${key}`, async ({ caller, db }) => {
        const ids = await seedHousehold(caller, household);
        await finalizeWrites(caller, household, ids, async () => tableRows(db));
      });
      expectSame(closed);
      expect(closed.history).toEqual([]);
    },
    120_000,
  );
});

describe("a closed year edited on screen", () => {
  const household = HOUSEHOLDS.find((h) => h.key === "ws-h2")!;
  /** ws-h2 with 2025 closed, then `edit`, given 2025's account rows. */
  const edited = (
    name: string,
    edit: (
      caller: Opened["caller"],
      rows: { id: number; performanceAccountId: number | null }[],
    ) => Promise<unknown>,
  ) =>
    compare(`edited:${name}`, async ({ caller }) => {
      await seedRecorded(caller, household);
      const { accountRows } = await caller.performance.computeSummary();
      await edit(
        caller,
        accountRows.filter((r) => r.year === 2025),
      );
    });

  it("an account's figures: no history row", async () => {
    const result = await edited("account", (caller, rows) =>
      caller.performance.updateAccount({
        id: rows[0]!.id,
        totalContributions: "4321.09",
      }),
    );
    expectSame(result);
    expect(result.history).toEqual([]);
  }, 60_000);

  it("an account's type: the $0 rows its old category kept are left out", async () => {
    const result = await edited("type", async (caller, rows) => {
      const accounts = await caller.performance.performanceAccounts.list();
      const account = accounts.find(
        (a) =>
          a.accountType !== "brokerage" &&
          rows.some((r) => r.performanceAccountId === a.id),
      )!;
      await caller.performance.performanceAccounts.update({
        id: account.id,
        institution: account.institution,
        ownerPersonId: account.ownerPersonId,
        ownershipType: account.ownershipType,
        parentCategory: "Retirement",
        accountType: "brokerage",
      });
    });
    expectSame(result);
    // The only account in 401k/IRA left it, so nothing but the stored $0 rows shows the category.
    expect(
      result.emptied
        .filter((r) => r.lifetime !== null)
        .map((r) => `${r.year} ${r.category}`),
    ).toEqual(["2025 401k/IRA", "2026 401k/IRA"]);
    expect(result.history).toEqual([]);
  }, 60_000);

  it("a category's own total: one history row holding what was typed over", async () => {
    const result = await edited("category", async (caller) => {
      const { annualRows } = await caller.performance.computeSummary();
      const row = annualRows.find(
        (r) => r.year === 2025 && r.category === "401k/IRA",
      )!;
      await caller.performance.updateAnnual({
        id: row.id,
        endingBalance: (row.endingBalance + 250).toFixed(2),
      });
    });
    expectSame(result);
    expect(result.history).toHaveLength(1);
    expect(result.history[0]).toMatchObject({
      year: 2025,
      category: "401k/IRA",
      endingBalance: 250,
    });
  }, 60_000);
});
