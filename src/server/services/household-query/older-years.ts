/**
 * The budget app's older years for a chat question. The app can be slow, so the wait has a limit
 * and no other query waits with it: this runs before a query takes its turn (sandbox.ts).
 */
import type { BudgetApiService } from "@/lib/budget-api";
import { log } from "@/lib/logger";
import type { ReadMemo } from "@/server/data/request-scope";
import {
  readOlderTransactions,
  type AppHistoryCtx,
} from "@/server/services/budget/app-history";
import { syncedHistory } from "@/server/services/budget/synced-history";

/** The longest one question waits for older years, all its fetches together. One request that
 *  fails all three tries takes 48 s (3 × 15 s, and 3 s between), so an app that is down is
 *  reported as that. Actual sends one request per account, so 20 accounts have 3 s each. */
export const OLDER_YEARS_LIMIT_MS = 60_000;

const TIMED_OUT = { failed: "timedOut" as const };
type Fetched =
  Awaited<ReturnType<typeof readOlderTransactions>> | typeof TIMED_OUT;
export type OlderYears = Fetched | null;

type OlderCtx = AppHistoryCtx & {
  /** The HTTP request's shared reads: one question is one request. */
  reads?: ReadMemo;
};

/** How long each question has waited, by its request. */
const waited = new WeakMap<ReadMemo, number>();
/** Fetches under way, by database, then app and year. Nothing is kept once one ends. */
const underWay = new WeakMap<object, Map<string, Promise<Fetched>>>();

/** One fetch, stopped at the limit: Actual isn't asked for the accounts still to come. */
async function fetchYears(
  ctx: OlderCtx,
  service: BudgetApiService,
  year: number,
): Promise<Fetched> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), OLDER_YEARS_LIMIT_MS);
  const [read] = await Promise.allSettled([
    readOlderTransactions(ctx.db, service, year, stop.signal),
  ]);
  clearTimeout(timer);
  if (read.status === "fulfilled") return read.value;
  if (stop.signal.aborted) return TIMED_OUT;
  throw read.reason;
}

/** The fetch under way for the same years, whoever asked, or a new one. */
function sharedFetch(
  ctx: OlderCtx,
  service: BudgetApiService,
  year: number,
): Promise<Fetched> {
  const fetches = underWay.get(ctx.db) ?? new Map<string, Promise<Fetched>>();
  underWay.set(ctx.db, fetches);
  const key = `${service}:${year}`;
  const running = fetches.get(key);
  if (running) return running;
  const fetch = fetchYears(ctx, service, year).finally(() =>
    fetches.delete(key),
  );
  fetches.set(key, fetch);
  return fetch;
}

/** `fetch`, or `timedOut` once this question has waited its limit. */
async function inTime(
  ctx: OlderCtx,
  service: BudgetApiService,
  year: number,
): Promise<Fetched> {
  const spent = ctx.reads ? (waited.get(ctx.reads) ?? 0) : 0;
  const left = OLDER_YEARS_LIMIT_MS - spent;
  if (left <= 0) return TIMED_OUT;
  const start = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), left);
  });
  try {
    const read = await Promise.race([sharedFetch(ctx, service, year), limit]);
    if (read === TIMED_OUT)
      log("warn", "household_query.older_years_timed_out", { service });
    return read;
  } finally {
    clearTimeout(timer);
    if (ctx.reads)
      waited.set(
        ctx.reads,
        (waited.get(ctx.reads) ?? 0) + performance.now() - start,
      );
  }
}

/** The years from `fromYear` that lie before the synced ones, or why they couldn't be read; null
 *  when there are none to fetch. A question that asks twice for the same years fetches once. */
export async function olderYears(
  ctx: OlderCtx,
  fromYear: number,
): Promise<OlderYears> {
  const { service, olderFrom } = await syncedHistory(ctx, fromYear);
  if (service === null || olderFrom === null) return null;
  return ctx.scope.share(`chat.olderYears:${service}:${olderFrom}`, () =>
    inTime(ctx, service, olderFrom),
  );
}
