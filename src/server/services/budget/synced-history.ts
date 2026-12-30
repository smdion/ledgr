/**
 * The budget app's synced transactions (this year and last) for one request, and the year to
 * fetch from when it asks for older ones, which are read for it alone and never stored.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import { oldestSearchYear } from "@/lib/pure/budget/merchant-spend";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { AppHistoryCtx } from "./app-history";
import { cachedSpendGroups } from "./spend-groups";

/** The synced years. `olderFrom` is the year to fetch from when `fromYear` (at most
 *  MERCHANT_LOOKBACK_YEARS back) lies before them, else null. `service` is null with no app
 *  connected, `cached` before a sync. */
export async function syncedHistory(ctx: AppHistoryCtx, fromYear?: number) {
  const service = await getActiveBudgetApi(ctx.db);
  if (service === "none") return { service: null, olderFrom: null };
  const cache = await cacheGet(ctx.db, service, "transactions");
  if (!cache) return { service, cached: null, olderFrom: null };
  const from = transactionsCachedFrom(cache.fetchedAt);
  const earliest = oldestSearchYear(Number(ctx.scope.today.slice(0, 4)));
  const year = fromYear && Math.max(fromYear, earliest);
  return {
    service,
    groups: await cachedSpendGroups(ctx.db, service),
    excludedNames: BUDGET_PROVIDERS[service].expenseExcludedCategories,
    cached: {
      transactions: cache.data,
      from,
      through: calendarDateOf(cache.fetchedAt),
    },
    olderFrom: year && `${year}-01-01` < from ? year : null,
  };
}
