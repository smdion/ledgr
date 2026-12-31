/**
 * Tiingo market prices: daily closes, fetched only by the background refresh and stored. Pages
 * read the stored ones; a benchmark's month-end prices are built from them.
 */
import "server-only";
import { and, asc, eq, gte, inArray, lt, max } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { excluded } from "@/lib/db/compat";
import {
  getDailyCloses,
  tiingoBlockedUntil,
  type TiingoDailyClose,
} from "@/lib/tiingo/client";
import { getTiingoApiKey } from "@/lib/tiingo/connection";
import { BudgetApiError } from "@/lib/budget-api/errors";
import { log } from "@/lib/logger";
import type { DailyClose } from "@/lib/pure/accounts/current-balances";
import {
  monthEndPrices,
  totalReturnSeries,
  type RawClose,
} from "@/lib/pure/investments/total-return";
import { addDays } from "@/lib/utils/date";
import type { Db } from "@/lib/db";

const CLOSE_COLUMNS = {
  date: schema.marketCloses.date,
  close: schema.marketCloses.close,
  divCash: schema.marketCloses.divCash,
  splitFactor: schema.marketCloses.splitFactor,
};
const rawCloseOf = (r: Record<keyof RawClose, string>): RawClose => ({
  date: r.date,
  close: Number(r.close),
  divCash: Number(r.divCash),
  splitFactor: Number(r.splitFactor),
});

/** The first day of closes a comparison from `year` needs: the December month-end before it,
 *  and the month before that. */
export const benchmarkPricesFrom = (year: number) => `${year - 1}-11-01`;

/** Each ticker's month-end total-return prices for a comparison from `fromYear`, built from
 *  its stored closes in one query; a ticker with none stored is absent. */
export async function readBenchmarkMonthlyPrices(
  db: Db,
  tickers: readonly string[],
  fromYear: number,
): Promise<Map<string, Map<string, number>>> {
  const t = schema.marketCloses;
  const rows = await db
    .select({ ticker: t.ticker, ...CLOSE_COLUMNS })
    .from(t)
    .where(
      and(
        inArray(t.ticker, [...tickers]),
        gte(t.date, benchmarkPricesFrom(fromYear)),
      ),
    )
    .orderBy(asc(t.ticker), asc(t.date));
  const byTicker = Map.groupBy(rows, (r) => r.ticker);
  return new Map(
    [...byTicker].map(([ticker, own]) => [
      ticker,
      monthEndPrices(own.map(rawCloseOf)),
    ]),
  );
}

/** Each ticker's newest stored close, as quoted (what a share is worth that day); a ticker with none is absent. */
export async function readLatestMarketCloses(
  db: Db,
  tickers: readonly string[],
): Promise<Map<string, { date: string; close: number }>> {
  if (tickers.length === 0) return new Map();
  const t = schema.marketCloses;
  const newest = db
    .select({ ticker: t.ticker, date: max(t.date).as("newest_date") })
    .from(t)
    .where(inArray(t.ticker, [...tickers]))
    .groupBy(t.ticker)
    .as("newest");
  const rows = await db
    .select({ ticker: t.ticker, date: t.date, close: t.close })
    .from(t)
    .innerJoin(
      newest,
      and(eq(t.ticker, newest.ticker), eq(t.date, newest.date)),
    );
  return new Map(
    rows.map((r) => [r.ticker, { date: r.date, close: Number(r.close) }]),
  );
}

/** A ticker missing the latest close is asked again at most this often:
 *  fund prices post hours after the 4 pm close, and the free plan allows
 *  50 requests an hour for every fund held. */
const DAILY_RETRY_MS = 30 * 60 * 1000;
/** Weekend plus a holiday: a stored series starting this far after `from`
 *  is missing its start. */
const MAX_MARKET_GAP_DAYS = 4;
/** Each ask for a new close re-reads the stored days this far back: a distribution or a
 *  correction can post after its day's close was stored. */
const REREAD_DAYS = 10;
type DailySeries = Map<string, DailyClose>;
/** When each ticker may be asked again. */
const nextAsk = new Map<string, number>();
/** A younger fund's day Tiingo was asked from and had no earlier close:
 *  from then on, its start is as complete as Tiingo has it. */
const answeredFrom = new Map<string, string>();
const inFlight = new Map<string, Promise<DailySeries | null>>();

/** Day → stored close from `from` on, as a total-return series; null when none is stored. */
export async function readDailyMarketCloses(
  db: Db,
  ticker: string,
  from: string,
): Promise<DailySeries | null> {
  const stored = await storedCloses(db, ticker, from);
  return stored.length > 0 ? totalReturnSeries(stored) : null;
}

/**
 * readDailyMarketCloses, after asking Tiingo only for what's missing, at most every half hour
 * per ticker. For the background refresh only. `latest` is the valuation date: the close it
 * expects stored.
 */
export async function getDailyMarketCloses(
  db: Db,
  ticker: string,
  from: string,
  latest: string,
): Promise<DailySeries | null> {
  const key = `${ticker}:${from}`;
  const running = inFlight.get(key);
  if (running) return running;
  const work = loadDailyCloses(db, ticker, from, latest).finally(() =>
    inFlight.delete(key),
  );
  inFlight.set(key, work);
  return work;
}

async function storedCloses(db: Db, ticker: string, from: string) {
  const t = schema.marketCloses;
  const rows = await db
    .select(CLOSE_COLUMNS)
    .from(t)
    .where(and(eq(t.ticker, ticker), gte(t.date, from)))
    .orderBy(asc(t.date));
  return rows.map(rawCloseOf);
}

/** The day to ask Tiingo from so a ticker's stored closes never skip a day: its newest stored
 *  close before `from`, else `from`. */
async function askFrom(db: Db, ticker: string, from: string) {
  const t = schema.marketCloses;
  const [before] = await db
    .select({ date: max(t.date) })
    .from(t)
    .where(and(eq(t.ticker, ticker), lt(t.date, from)));
  return before?.date ?? from;
}

/** Rows one insert binds: 6 values each, under SQLite's 32,766 and PostgreSQL's 65,535. */
const ROWS_PER_INSERT = 1000;

/** The ticker save now running or last run. */
let lastSave: Promise<unknown> = Promise.resolve();

/** Tickers are fetched together and saved in turn: while another write runs, they wait on one
 *  database connection, not on one each, which could leave none for the pages. */
function storeInTurn(...args: Parameters<typeof storeCloses>): Promise<void> {
  const mine = () => storeCloses(...args);
  const save = lastSave.then(mine, mine); // one ticker's failed save doesn't stop the next
  lastSave = save;
  return save;
}

/** Stores the closes in one transaction: a failure part way leaves no gap in the series. */
async function storeCloses(
  db: Db,
  ticker: string,
  closes: readonly TiingoDailyClose[],
): Promise<void> {
  const t = schema.marketCloses;
  await db.transaction(async (tx) => {
    for (let i = 0; i < closes.length; i += ROWS_PER_INSERT)
      await tx
        .insert(t)
        .values(
          closes.slice(i, i + ROWS_PER_INSERT).map((r) => ({
            ticker,
            date: r.date,
            close: String(r.close),
            divCash: String(r.divCash),
            splitFactor: String(r.splitFactor),
          })),
        )
        .onConflictDoUpdate({
          target: [t.ticker, t.date],
          set: {
            close: excluded(t.close),
            divCash: excluded(t.divCash),
            splitFactor: excluded(t.splitFactor),
            fetchedAt: excluded(t.fetchedAt),
          },
        });
  });
}

async function loadDailyCloses(
  db: Db,
  ticker: string,
  from: string,
  latest: string,
): Promise<DailySeries | null> {
  const stored = await storedCloses(db, ticker, from);
  const startMissing = (rows: typeof stored) =>
    rows.length === 0 || rows[0]!.date > addDays(from, MAX_MARKET_GAP_DAYS);
  const knownFrom = answeredFrom.get(ticker);
  const missingStart =
    startMissing(stored) && !(knownFrom !== undefined && knownFrom <= from);
  const missingLatest = stored.length > 0 && stored.at(-1)!.date < latest;
  const now = Date.now();
  const result = () => (stored.length > 0 ? totalReturnSeries(stored) : null);
  if (!missingStart && !missingLatest) return result();
  if (now < (nextAsk.get(ticker) ?? 0)) return result();
  const apiKey = await getTiingoApiKey(db);
  if (!apiKey || tiingoBlockedUntil()) return result();
  nextAsk.set(ticker, now + DAILY_RETRY_MS);
  try {
    const fetched = await getDailyCloses(
      apiKey,
      ticker,
      missingStart
        ? await askFrom(db, ticker, from)
        : addDays(stored.at(-1)!.date, -REREAD_DAYS),
    );
    await storeInTurn(db, ticker, fetched);
    const merged = await storedCloses(db, ticker, from);
    // Nothing at all: Tiingo has no prices for it yet, so not asked again today.
    if (merged.length === 0) nextAsk.set(ticker, now + SETTLED_RETRY_MS);
    else if (missingStart && startMissing(merged))
      answeredFrom.set(ticker, from);
    return merged.length > 0 ? totalReturnSeries(merged) : null;
  } catch (err) {
    log("warn", "daily_closes_failed", {
      ticker,
      error: err instanceof Error ? err.message : String(err),
    });
    const blip = !(err instanceof BudgetApiError) || err.isRetryable;
    nextAsk.set(ticker, now + (blip ? FAILURE_RETRY_MS : SETTLED_RETRY_MS));
    return result();
  }
}

/** A failed fetch that's likely a blip is tried again after this long. */
const FAILURE_RETRY_MS = 15 * 60 * 1000;
/** An answer that won't change soon (an unknown ticker, no prices yet) is
 *  asked again after a day. */
const SETTLED_RETRY_MS = 24 * 60 * 60 * 1000;
