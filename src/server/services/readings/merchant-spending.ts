/**
 * The merchant spending reading's inputs: the synced transactions (this year and last), and on
 * request older years fetched from the budget app for this search alone, never stored.
 */
import {
  cacheGet,
  getActiveBudgetApi,
  getClientForService,
  type BudgetApiService,
} from "@/lib/budget-api";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import {
  externalFailure,
  type BudgetApiErrorCode,
} from "@/lib/budget-api/errors";
import type { OlderFailure } from "@/lib/config/display-labels/merchant-spending";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import type { Db } from "@/lib/db";
import { log } from "@/lib/logger";
import {
  merchantSpendingReadingOf,
  oldestSearchYear,
} from "@/lib/pure/budget/merchant-spend";
import { calendarDateOf, type CalendarDate } from "@/lib/utils/calendar-date";
import type { RequestScope } from "@/server/data/request-scope";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

type Ctx = { db: Db; scope: Pick<RequestScope, "db" | "today" | "share"> };

const FAILURE_BY_CODE: Partial<Record<BudgetApiErrorCode, OlderFailure>> = {
  auth: "reconnect",
  "rate-limit": "rateLimited",
};

/** Transactions from 1 January of `fromYear`, fetched for one search, or why they couldn't be
 *  (no readable connection, the app's own failure). The search reads them; nothing writes them. */
async function fetchOlder(db: Db, service: BudgetApiService, fromYear: number) {
  const from: CalendarDate = `${fromYear}-01-01`;
  const client = await getClientForService(db, service);
  const reconnect: OlderFailure = "reconnect";
  if (!client) return { failed: reconnect };
  const [fetched] = await Promise.allSettled([client.getTransactions(from)]);
  if (fetched.status === "fulfilled")
    return { from, transactions: fetched.value };
  // Only the app's own failure is a state; any other error throws.
  const { external } = externalFailure(fetched.reason);
  if (!external) throw fetched.reason;
  log("warn", "merchant_spending.older_failed", {
    service,
    code: external.code,
  });
  return { failed: FAILURE_BY_CODE[external.code] ?? "failed" };
}

/** The reading for `search`: the cached years, plus years from `fromYear` (at most
 *  MERCHANT_LOOKBACK_YEARS back) fetched when they lie before the cache. */
export async function merchantSpendingReading(
  ctx: Ctx,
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
  const olderFrom = (year: number) => {
    const run = () => fetchOlder(ctx.db, active, year);
    // One fetch per app and year for the request: a chat turn's searches share it.
    return ctx.db === ctx.scope.db
      ? ctx.scope.share(`merchantSpending.older:${active}:${year}`, run)
      : run();
  };
  const older =
    fromYear && `${fromYear}-01-01` < from ? await olderFrom(fromYear) : null;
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
