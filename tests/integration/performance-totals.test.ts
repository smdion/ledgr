/**
 * Performance's totals on every frozen backup that stored them: once restored, each row worked out from the accounts'
 * records and the recorded history equals, to the cent, the row the Performance page showed from the
 * yearly totals older versions stored. The restore keeps those totals, so both sides read one
 * database.
 */
import "../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { gunzipSync } from "node:zlib";
import { createTestCaller } from "../routers/setup-app";
import { admin } from "../fixtures/restore-callers";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { importBackup } from "@/lib/db/backup/version-logic";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import {
  differences,
  shownTotals,
  withoutEmpty,
} from "@/lib/db/migrate/v0128-history-rows";
import { listPerformanceAccounts } from "@/server/data/account-names";
import {
  getAccountPerformance,
  listClosedYears,
  listPerformanceHistory,
} from "@/server/data/performance-rows";
import { loadPerformanceTotals } from "@/server/services/performance/totals";

const BACKUPS = path.resolve("tests/fixtures/frozen-backups");
const readBackup = (release: string) =>
  JSON.parse(
    gunzipSync(
      fs.readFileSync(path.join(BACKUPS, `${release}.json.gz`)),
    ).toString("utf8"),
  ) as BackupData;

/** The backups that hold stored yearly totals. One written since the bridge has none to compare. */
const releases = fs
  .readdirSync(BACKUPS)
  .filter((f) => f.endsWith(".json.gz"))
  .map((f) => f.replace(/\.json\.gz$/, ""))
  .filter((release) => "annual_performance" in readBackup(release).tables);

/** The page's rows as the stored totals gave them, and as they are worked out now. */
async function compare(db: Db) {
  const old = await db.select().from(schema.annualPerformanceBeforeBridge);
  const { shown, unsplitYears, records } = shownTotals(
    old,
    await getAccountPerformance(db),
    await listPerformanceAccounts(db),
  );
  const worked = await loadPerformanceTotals(db);
  return {
    old,
    shown: withoutEmpty(shown, records),
    worked: worked.rows,
    unsplit: { shown: unsplitYears, worked: worked.unsplitYears },
  };
}

describe("a restored backup's Performance totals", () => {
  it.each(releases)(
    "%s",
    async (release) => {
      const { rawDb, cleanup } = await createTestCaller();
      try {
        await importBackup(rawDb, readBackup(release), admin);
        const { old, shown, worked, unsplit } = await compare(rawDb);
        expect(old.length).toBeGreaterThan(0);
        expect(shown.length).toBeGreaterThan(0);
        expect(differences(shown, worked)).toEqual([]);
        expect(unsplit.worked).toEqual(unsplit.shown);

        // 2023 has no account records. Before v0.11.1 its Portfolio row was less than its category.
        const history = await listPerformanceHistory(rawDb);
        expect([
          ["2023 401k/IRA", "2023 Portfolio"],
          ["2023 401k/IRA", "2023 Brokerage"],
        ]).toContainEqual(history.map((h) => `${h.year} ${h.category}`));
        expect([...(await listClosedYears(rawDb))]).toEqual([
          ...new Set(old.filter((r) => r.isFinalized).map((r) => r.year)),
        ]);
      } finally {
        cleanup();
      }
    },
    60_000,
  );
});
