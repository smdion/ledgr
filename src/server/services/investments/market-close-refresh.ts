/**
 * Market prices off the request path: pages read the stored closes (the previous value); this
 * refresh asks Tiingo for the missing ones. It runs after a SimpleFIN sync or a Tiingo key is
 * saved, and every half hour (instrumentation.node.ts).
 */
import "server-only";
import { min } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { benchmarkTickers } from "@/lib/config/benchmarks";
import { log } from "@/lib/logger";
import { getTiingoApiKey } from "@/lib/tiingo/connection";
import { valuationDateFor } from "@/lib/pure/investments/market-calendar";
import { addDays } from "@/lib/utils/date";
import { loadLatestHoldings } from "@/server/data/investments";
import { householdWithdrawalsStart } from "@/server/services/profiles/retirement-year";
import { computeCurrentBalances } from "@/server/services/investments/current-balances";
import {
  benchmarkPricesFrom,
  getDailyMarketCloses,
} from "@/server/services/investments/market-prices";
import type { Db } from "@/lib/db";

/** Days of closes Holdings needs stored: its newest close, past a long weekend. */
const HOLDINGS_WINDOW_DAYS = 10;

/** A benchmark's close is asked for this long after the market closes, once every fund's has
 *  posted: one request a day each, so the hourly quota is left for the funds held. */
const BENCHMARK_CLOSE_WAIT_MS = 12 * 60 * 60 * 1000;

/** Stores each benchmark's and bucket proxy's closes, from the first Performance year. */
async function refreshBenchmarkCloses(db: Db, asOf: Date): Promise<void> {
  const [first] = await db
    .select({ year: min(schema.accountPerformance.year) })
    .from(schema.accountPerformance);
  if (first?.year == null) return;
  const from = benchmarkPricesFrom(first.year);
  const latest = valuationDateFor(
    new Date(asOf.getTime() - BENCHMARK_CLOSE_WAIT_MS),
  );
  const tickers = benchmarkTickers(await householdWithdrawalsStart(db, asOf));
  await Promise.all(
    tickers.map((t) => getDailyMarketCloses(db, t, from, latest)),
  );
}

/** Stores the closes pages read: the benchmarks' for Benchmarks, and every held fund's for
 *  Current Balances and Holdings. Never throws. */
export async function refreshMarketCloses(db: Db, asOf: Date): Promise<void> {
  try {
    const apiKey = await getTiingoApiKey(db);
    if (!apiKey) return;
    // First: a benchmark also held then has its whole history asked for, not the last days.
    await refreshBenchmarkCloses(db, asOf);
    await computeCurrentBalances(db, asOf, getDailyMarketCloses);
    // Holdings prices every held fund, cash-like ones included.
    const today = valuationDateFor(asOf);
    const from = addDays(today, -HOLDINGS_WINDOW_DAYS);
    const held = (await loadLatestHoldings(db)).flatMap((h) =>
      h.ticker ? [h.ticker] : [],
    );
    await Promise.all(
      [...new Set(held)].map((t) => getDailyMarketCloses(db, t, from, today)),
    );
  } catch (err) {
    log("warn", "market_close_refresh_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
