/**
 * The budget app's transactions for one request: the synced ones (this year and last), and on
 * request older years fetched from the app for it alone, never stored.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import { oldestSearchYear } from "@/lib/pure/budget/merchant-spend";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { olderTransactions, type AppHistoryCtx } from "./app-history";
import { cachedSpendGroups } from "./spend-groups";

/** The synced years, plus years from `fromYear` (at most MERCHANT_LOOKBACK_YEARS back) fetched
 *  when they lie before them. `service` is null with no app connected, `cached` before a sync. */
export async function syncedHistory(ctx: AppHistoryCtx, fromYear?: number) {
  const service = await getActiveBudgetApi(ctx.db);
  if (service === "none") return { service: null };
  const cache = await cacheGet(ctx.db, service, "transactions");
  if (!cache) return { service, cached: null };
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
    older:
      year && `${year}-01-01` < from
        ? await olderTransactions(ctx, service, year)
        : null,
  };
}
