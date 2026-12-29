/**
 * The values derived from a portfolio snapshot's balances (Performance ending balances and
 * rollups, the budget-API push), in one place for both the create and single-balance edit paths.
 */
import { and, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { log } from "@/lib/logger";
import { userMessageFor } from "@/lib/budget-api/errors";
import type { NotSentPart } from "@/lib/config/snapshot-sync-labels";
import { NO_READER } from "@/lib/config/display-labels";
import { computeSnapshotEndingBalances } from "@/lib/pure/accounts/portfolio";
import { parseEstimatedFields } from "@/lib/pure/investments/performance-annotations";
import { calendarYear } from "@/lib/utils/date";
import { getAccountRowsOfYear } from "@/server/data/performance-rows";
import { lastSnapshotPerYear } from "@/server/services/net-worth/year-end-snapshots";
import {
  captureYearRollups,
  syncYearRollups,
} from "@/server/services/performance/performance-rollups";
import {
  beginNextYear,
  lockOpenYears,
  makeYearRecords,
} from "@/server/services/performance/year-records";
import { pushSnapshotToBudgetApi } from "@/server/services/sync/budget-api-push";
import type { PushSnapshotMode } from "@/server/services/sync/budget-api-push";
import type { DbOrTx } from "@/lib/db";

type SnapshotPerformanceSync = "synced" | "earlier-snapshot" | "year-finalized";

/**
 * After a snapshot's balances are written, in the same transaction: every open year's accounts have
 * their records (makeYearRecords), the snapshot's year ends at its balances, and each next year
 * begins where the one before ends. `accounts` is the snapshot's full resolved set; `today` is the
 * household's day. Leaves `performance_last_updated` alone.
 */
export async function refreshSnapshotYearDerivatives(
  tx: DbOrTx,
  snapshotDate: string,
  accounts: {
    performanceAccountId: number | null;
    amount: string;
    /** For an account the snapshot adds, when the form asked. */
    openedThatYear?: boolean;
  }[],
  today: string,
): Promise<SnapshotPerformanceSync> {
  const opened = new Map<number, boolean>();
  for (const { performanceAccountId, openedThatYear } of accounts)
    if (performanceAccountId !== null && openedThatYear !== undefined)
      opened.set(performanceAccountId, openedThatYear);
  const openYears = await lockOpenYears(tx, calendarYear(today), [
    calendarYear(snapshotDate),
  ]);
  await makeYearRecords(tx, openYears, {
    year: calendarYear(snapshotDate),
    opened,
  });
  const performance = await endYearAtSnapshot(tx, snapshotDate, accounts);
  for (const year of openYears) await beginNextYear(tx, year);
  return performance;
}

/** Re-derive the year's `ending_balance` and `annual_performance` rollups from the snapshot when it
 *  is the year's latest and the year isn't finalized. Under the year's lock. */
async function endYearAtSnapshot(
  tx: DbOrTx,
  snapshotDate: string,
  accounts: { performanceAccountId: number | null; amount: string }[],
): Promise<SnapshotPerformanceSync> {
  const snapshotYear = calendarYear(snapshotDate);
  const last = (await lastSnapshotPerYear(tx)).get(snapshotYear);
  if (last && last.date > snapshotDate) return "earlier-snapshot";
  const [finalized] = await tx
    .select({ id: schema.annualPerformance.id })
    .from(schema.annualPerformance)
    .where(
      and(
        eq(schema.annualPerformance.year, snapshotYear),
        eq(schema.annualPerformance.isFinalized, true),
      ),
    )
    .limit(1);
  if (finalized) return "year-finalized";

  const currentYearAccountPerf = await getAccountRowsOfYear(tx, snapshotYear);

  const perfTotals = computeSnapshotEndingBalances(accounts);
  if (perfTotals.size === 0) return "synced";
  const before = await captureYearRollups(tx, snapshotYear);

  const updatedPerfIds = new Set<number>();
  for (const accountPerf of currentYearAccountPerf) {
    if (
      accountPerf.performanceAccountId &&
      perfTotals.has(accountPerf.performanceAccountId)
    ) {
      if (updatedPerfIds.has(accountPerf.performanceAccountId)) {
        log("warn", "snapshot_sync_duplicate_perf_row", {
          accountPerfId: accountPerf.id,
          performanceAccountId: accountPerf.performanceAccountId,
          year: snapshotYear,
        });
        continue;
      }
      updatedPerfIds.add(accountPerf.performanceAccountId);
      const newBalance = perfTotals.get(accountPerf.performanceAccountId)!;
      // A snapshot is a real balance, so the ending is not an estimate.
      await tx
        .update(schema.accountPerformance)
        .set({
          endingBalance: newBalance.toFixed(2),
          estimatedFields: parseEstimatedFields(
            accountPerf.estimatedFields,
          ).filter((f) => f !== "endingBalance"),
        })
        .where(eq(schema.accountPerformance.id, accountPerf.id));
    }
  }

  await syncYearRollups(tx, before);
  return "synced";
}

type SnapshotPushResult = {
  pushed: boolean;
  accountsPushed: number;
  accountsSkipped?: number;
  error?: string;
  notSent?: NotSentPart[];
};

/**
 * Post a snapshot's balances to the active budget API, if configured with mappings. Never throws:
 * a budget-API failure must not roll back a committed snapshot; the caller surfaces `error`.
 */
export async function pushSnapshotIfConfigured(
  db: DbOrTx,
  opts: {
    snapshotId: number;
    snapshotDate: string;
    mode: PushSnapshotMode;
    asOfDate: Date;
  },
): Promise<SnapshotPushResult> {
  try {
    const { getActiveBudgetApi, getClientForService, getApiConnection } =
      await import("@/lib/budget-api");
    const active = await getActiveBudgetApi(db);
    if (active === "none") return { pushed: false, accountsPushed: 0 };

    const conn = await getApiConnection(db, active);
    const mappings = conn?.accountMappings ?? [];
    if (mappings.length === 0) return { pushed: false, accountsPushed: 0 };
    // Mappings live on the saved connection: no client means unreadable.
    const client = await getClientForService(db, active);
    if (!client) {
      const { noClientRefusal } =
        await import("@/server/services/budget/budget-client");
      const error = await noClientRefusal(db, active, NO_READER);
      return { pushed: false, accountsPushed: 0, error };
    }

    const result = await pushSnapshotToBudgetApi({
      db,
      snapshotId: opts.snapshotId,
      snapshotDate: opts.snapshotDate,
      mappings,
      client,
      mode: opts.mode,
      asOfDate: opts.asOfDate,
    });
    return {
      pushed: true,
      accountsPushed: result.groupsPosted,
      accountsSkipped: result.groupsSkipped,
      notSent: result.notSent,
    };
  } catch (e) {
    return {
      pushed: false,
      accountsPushed: 0,
      error:
        userMessageFor(e) ?? (e instanceof Error ? e.message : "Unknown error"),
    };
  }
}
