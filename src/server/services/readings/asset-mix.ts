/**
 * The asset mix reading over the Benchmarks holdings overview. Benchmarks' overview carries it as
 * `mix`, so the page and the chat read one build of it.
 */
import { loadHoldingsOverviewWithMix } from "@/server/services/investments/holdings-overview";
import type { Db } from "@/lib/db";

/** The asset mix reading alone, as the readings router serves it. */
export async function assetMixReading(db: Db, asOf: Date) {
  return (await loadHoldingsOverviewWithMix(db, asOf)).mix;
}
