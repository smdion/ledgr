/**
 * The merchant spending reading's inputs: the synced transactions (this year and last), and on
 * request older years fetched from the budget app for this search alone, never stored.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import {
  merchantSpendingReadingOf,
  oldestSearchYear,
} from "@/lib/pure/budget/merchant-spend";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import {
  olderTransactions,
  type AppHistoryCtx,
} from "@/server/services/budget/app-history";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

/** The reading for `search`: the cached years, plus years from `fromYear` (at most
 *  MERCHANT_LOOKBACK_YEARS back) fetched when they lie before the cache. */
export async function merchantSpendingReading(
  ctx: AppHistoryCtx,
  input: { search: string; fromYear?: number },
) {
  const active = await getActiveBudgetApi(ctx.db);
  if (active === "none") return merchantSpendingReadingOf({ service: null });
  const cache = await cacheGet(ctx.db, active, "transactions");
  if (!cache)
    return merchantSpendingReadingOf({ service: active, cached: null });
  const from = transactionsCachedFrom(cache.fetchedAt);
  const earliest = oldestSearchYear(Number(ctx.scope.today.slice(0, 4)));
  const fromYear = input.fromYear && Math.max(input.fromYear, earliest);
  const older =
    fromYear && `${fromYear}-01-01` < from
      ? await olderTransactions(ctx, active, fromYear)
      : null;
  return merchantSpendingReadingOf({
    search: input.search,
    service: active,
    groups: await cachedSpendGroups(ctx.db, active),
    excludedNames: BUDGET_PROVIDERS[active].expenseExcludedCategories,
    cached: {
      transactions: cache.data,
      from,
      through: calendarDateOf(cache.fetchedAt),
    },
    older,
  });
}
