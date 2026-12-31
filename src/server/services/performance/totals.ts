/** Performance's totals, for a reader that wants no more of the page. */
import type { DbOrTx } from "@/lib/db";
import { performanceTotals } from "@/lib/pure/investments/performance-totals";
import { totalsInput } from "@/lib/pure/investments/performance-totals-input";
import { listPerformanceAccounts } from "@/server/data/account-names";
import {
  getAccountPerformance,
  listPerformanceHistory,
} from "@/server/data/performance-rows";

/** Every total as the household's records stand now, in a transaction as its edits leave them. */
export async function loadPerformanceTotals(db: DbOrTx) {
  // One query at a time: `db` can be a transaction's single connection.
  const records = await getAccountPerformance(db);
  const history = await listPerformanceHistory(db);
  const accounts = await listPerformanceAccounts(db);
  // As on the page, a record whose account is gone isn't counted.
  const known = new Set(accounts.map((a) => a.id));
  return performanceTotals(
    totalsInput(
      records.filter((r) => known.has(r.performanceAccountId)),
      history,
      accounts,
    ),
  );
}
