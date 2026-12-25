/**
 * The Year-over-Year Comparison reading's inputs: the active budget app's synced transactions
 * and categories, and the period from the household's day.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import type { ComparisonPeriod } from "@/lib/config/display-labels/expenses-comparison";
import type { Db } from "@/lib/db";
import {
  comparisonPeriods,
  type ComparisonPeriods,
} from "@/lib/pure/budget/comparison-periods";
import { expensesComparisonReadingOf } from "@/lib/pure/budget/expenses-comparison";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { RequestScope } from "@/server/data/request-scope";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

/** The comparison over `periods`, from the active budget app's synced data. */
export async function expensesComparisonOver(
  db: Db,
  periods: ComparisonPeriods,
) {
  const active = await getActiveBudgetApi(db);
  if (active === "none")
    return expensesComparisonReadingOf({ service: null, periods });
  const cache = await cacheGet(db, active, "transactions");
  if (!cache)
    return expensesComparisonReadingOf({
      service: active,
      periods,
      cached: null,
    });
  return expensesComparisonReadingOf({
    service: active,
    periods,
    groups: await cachedSpendGroups(db, active),
    excludedNames: BUDGET_PROVIDERS[active].expenseExcludedCategories,
    cached: {
      transactions: cache.data,
      from: transactionsCachedFrom(cache.fetchedAt),
      through: calendarDateOf(cache.fetchedAt),
    },
  });
}

/** The reading for `period` (this month by default, as the page opens). */
export function expensesComparisonReading(
  ctx: { db: Db; scope: Pick<RequestScope, "today"> },
  input?: { period?: ComparisonPeriod },
) {
  return expensesComparisonOver(
    ctx.db,
    comparisonPeriods(input?.period ?? "month", ctx.scope.today),
  );
}
