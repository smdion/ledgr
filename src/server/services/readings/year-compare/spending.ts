/**
 * Compare Years' spending section: the budget app's synced transactions, and older ones read from
 * the app for this comparison and never stored. It is its own reading, so a slow or failing app
 * holds up no other section.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import { noYearSpending, yearSpendingOf } from "@/lib/pure/budget/year-spend";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { calendarYear } from "@/lib/utils/date";
import {
  olderTransactions,
  type AppHistoryCtx,
} from "@/server/services/budget/app-history";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

/** The two years' spending, in time order whichever way they are given. */
export async function yearCompareSpendingReading(
  ctx: AppHistoryCtx,
  { yearA, yearB }: { yearA: number; yearB: number },
) {
  const service = await getActiveBudgetApi(ctx.db);
  if (service === "none") return noYearSpending(null);
  const cache = await cacheGet(ctx.db, service, "transactions");
  if (!cache) return noYearSpending(service);
  const from = transactionsCachedFrom(cache.fetchedAt);
  const years = {
    earlier: Math.min(yearA, yearB),
    later: Math.max(yearA, yearB),
  };
  return yearSpendingOf(
    {
      years,
      service,
      groups: await cachedSpendGroups(ctx.db, service),
      excludedNames: BUDGET_PROVIDERS[service].expenseExcludedCategories,
      cached: {
        transactions: cache.data,
        from,
        through: calendarDateOf(cache.fetchedAt),
      },
      older:
        years.earlier < calendarYear(from)
          ? await olderTransactions(ctx, service, years.earlier)
          : null,
    },
    calendarYear(ctx.scope.today),
  );
}
