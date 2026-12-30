/** The merchant spending reading, over the budget app's synced transactions and any older years
 *  this search asks for. */
import { merchantSpendingReadingOf } from "@/lib/pure/budget/merchant-spend";
import type { AppHistoryCtx } from "@/server/services/budget/app-history";
import { syncedHistory } from "@/server/services/budget/synced-history";

/** The reading for `search`, from `fromYear` where given. */
export async function merchantSpendingReading(
  ctx: AppHistoryCtx,
  input: { search: string; fromYear?: number },
) {
  const history = await syncedHistory(ctx, input.fromYear);
  if (history.service === null || history.cached === null)
    return merchantSpendingReadingOf(history);
  return merchantSpendingReadingOf({ search: input.search, ...history });
}
