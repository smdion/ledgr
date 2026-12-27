/** The Tax Buckets "Now" reading's input: the latest snapshot's breakdown, read once. */
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { taxBucketsReadingOf } from "@/lib/pure/accounts/tax-buckets/now-reading";
import {
  loadTaxBuckets,
  taxBucketView,
} from "@/server/services/tax/tax-bucket-breakdown";

export async function taxBucketsReading(ctx: { db: Db; scope: RequestScope }) {
  const load = await loadTaxBuckets(ctx.db, ctx.scope.asOf);
  return taxBucketsReadingOf(taxBucketView(load), load.snapshotData !== null);
}
