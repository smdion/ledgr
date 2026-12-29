/** The first day stored SimpleFIN transactions reach, and the most days a sync can ask for. Apart
 *  from the sync itself: every projection reads it, for the money in so far. */
import "server-only";
import { eq, min } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { SIMPLEFIN_MANUAL_SYNC_MIN_GAP_MS } from "@/lib/simplefin/request-log";
import {
  DEFAULT_MAX_WINDOW_DAYS,
  feedCoverageStart,
  transactionWindowStart,
} from "@/lib/pure/sync/simplefin-window";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { DbOrTx } from "@/lib/db";

export const WINDOW_LIMIT_KEY = "simplefin_window_limit_days";
export const INVESTMENTS_FIRST_SYNCED_AT_KEY =
  "simplefin_investments_first_synced_at";

/** When the household's first complete ingest ran, and the earliest day it asked for. */
async function firstIngest(
  db: DbOrTx,
): Promise<{ at: Date; since: Date } | null> {
  const rows = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, INVESTMENTS_FIRST_SYNCED_AT_KEY));
  const value = rows[0]?.value;
  if (typeof value !== "string") return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  const since = transactionWindowStart(null, at, await getWindowLimitDays(db));
  return { at, since };
}

/**
 * The earliest day stored transactions are complete from: SimpleFIN's
 * 90-day window before the first complete ingest. Null before any ingest.
 */
export async function getTransactionCoverageStart(
  db: DbOrTx,
): Promise<Date | null> {
  return (await firstIngest(db))?.since ?? null;
}

/** The first day each feed's stored transactions reach (feedCoverageStart), by feed. Empty before
 *  any ingest. */
export async function loadFeedCoverage(
  db: DbOrTx,
): Promise<Map<number, string>> {
  const b = schema.simplefinAccountBalances;
  const t = schema.investmentTransactions;
  const [first, feeds, balances, sent] = await Promise.all([
    firstIngest(db),
    db
      .select({ id: schema.simplefinAccounts.id })
      .from(schema.simplefinAccounts),
    db
      .select({ id: b.simplefinAccountId, at: min(b.createdAt) })
      .from(b)
      .groupBy(b.simplefinAccountId),
    db
      .select({ id: t.simplefinAccountId, day: min(t.posted) })
      .from(t)
      .groupBy(t.simplefinAccountId),
  ]);
  if (first === null) return new Map();
  // What the first sync stored was stored before the next one could start.
  const nextSync = first.at.getTime() + SIMPLEFIN_MANUAL_SYNC_MIN_GAP_MS;
  const connectedLater = new Map(
    balances.flatMap(({ id, at }) =>
      at && new Date(at).getTime() >= nextSync
        ? [[id, calendarDateOf(new Date(at))] as const]
        : [],
    ),
  );
  const firstSent = new Map(sent.map(({ id, day }) => [id, day]));
  return new Map(
    feeds.map(({ id }) => [
      id,
      feedCoverageStart({
        householdStart: calendarDateOf(first.since),
        connectedLater: connectedLater.get(id) ?? null,
        firstSent: firstSent.get(id) ?? null,
      }),
    ]),
  );
}

/** How many days of history to request: the default, or less if the provider said its limit is lower. */
export async function getWindowLimitDays(db: DbOrTx): Promise<number> {
  const rows = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, WINDOW_LIMIT_KEY));
  const stored = Number(rows[0]?.value);
  return Number.isFinite(stored) && stored > 0
    ? Math.min(DEFAULT_MAX_WINDOW_DAYS, stored)
    : DEFAULT_MAX_WINDOW_DAYS;
}
