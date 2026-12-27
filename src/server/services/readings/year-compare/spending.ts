/**
 * Compare Years' spending section: the budget app's synced transactions, and older ones read from
 * the app for this comparison and never stored. It is its own reading, so a slow or failing app
 * holds up no other section.
 */
import { cacheGet, getActiveBudgetApi } from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import type { SpendHistory } from "@/lib/pure/budget/spend-window";
import { budgetMonths, yearBudgetsOf } from "@/lib/pure/budget/year-budget";
import {
  noYearSpending,
  yearSpendingOf,
  type YearSpendingReading,
} from "@/lib/pure/budget/year-spend";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { calendarYear } from "@/lib/utils/date";
import {
  monthBudgets,
  olderTransactions,
  type AppHistoryCtx,
} from "@/server/services/budget/app-history";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

/** The two years' spending, in time order whichever way they are given. `withBudget` adds what the
 *  app budgeted: a request per month compared, so only the page asks for it. */
export async function yearCompareSpendingReading(
  ctx: AppHistoryCtx,
  {
    yearA,
    yearB,
    withBudget,
  }: { yearA: number; yearB: number; withBudget?: boolean },
): Promise<YearSpendingReading> {
  const service = await getActiveBudgetApi(ctx.db);
  if (service === "none") return noYearSpending(null);
  const cache = await cacheGet(ctx.db, service, "transactions");
  if (!cache) return noYearSpending(service);
  const from = transactionsCachedFrom(cache.fetchedAt);
  const years = {
    earlier: Math.min(yearA, yearB),
    later: Math.max(yearA, yearB),
  };
  const { expenseExcludedCategories, expenseExcludedGroups } =
    BUDGET_PROVIDERS[service];
  const older =
    years.earlier < calendarYear(from)
      ? await olderTransactions(ctx, service, years.earlier)
      : null;
  const history: SpendHistory = {
    years,
    service,
    groups: await cachedSpendGroups(ctx.db, service),
    excludedNames: expenseExcludedCategories,
    cached: {
      transactions: cache.data,
      from,
      through: calendarDateOf(cache.fetchedAt),
    },
    older,
  };
  const reading = yearSpendingOf(history, calendarYear(ctx.scope.today));
  if (!withBudget || !reading.spending) return reading;
  const wanted = Object.values(budgetMonths(history)).flat();
  // An app that just failed isn't asked again.
  const read =
    older && "failed" in older
      ? older
      : await monthBudgets(ctx.db, service, wanted);
  const budget = yearBudgetsOf(history, read, expenseExcludedGroups);
  return { ...reading, budget };
}
