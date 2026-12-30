/**
 * What the budget app holds beyond the synced cache, read for one request and never stored: the
 * merchant search's and Compare Years' older transactions, and Compare Years' month budgets.
 */
import { getClientForService, type BudgetApiService } from "@/lib/budget-api";
import {
  externalFailure,
  type BudgetApiErrorCode,
} from "@/lib/budget-api/errors";
import type { BudgetAPIClient } from "@/lib/budget-api/interface";
import type { OlderFailure } from "@/lib/config/display-labels/merchant-spending";
import type { Db } from "@/lib/db";
import { log } from "@/lib/logger";
import type { CalendarDate } from "@/lib/utils/calendar-date";
import type { RequestScope } from "@/server/data/request-scope";

export type AppHistoryCtx = {
  db: Db;
  scope: Pick<RequestScope, "db" | "today" | "share">;
};

const FAILURE_BY_CODE: Partial<Record<BudgetApiErrorCode, OlderFailure>> = {
  auth: "reconnect",
  "rate-limit": "rateLimited",
};

/** What `read` gets from the app, or why it couldn't (no readable connection, the app's own
 *  failure). Any other error throws. */
async function fromApp<T extends object>(
  db: Db,
  service: BudgetApiService,
  read: (client: BudgetAPIClient) => Promise<T>,
): Promise<T | { failed: OlderFailure }> {
  const client = await getClientForService(db, service);
  if (!client) return { failed: "reconnect" };
  const [fetched] = await Promise.allSettled([read(client)]);
  if (fetched.status === "fulfilled") return fetched.value;
  const { external } = externalFailure(fetched.reason);
  if (!external) throw fetched.reason;
  log("warn", "budget_app.history_failed", { service, code: external.code });
  return { failed: FAILURE_BY_CODE[external.code] ?? "failed" };
}

/** What the app budgeted in each of `months` ("YYYY-MM"), or why it couldn't be read. */
export const monthBudgets = (
  db: Db,
  service: BudgetApiService,
  months: readonly string[],
) =>
  fromApp(db, service, async (client) => ({
    months: await client.getMonthBudgets(months),
  }));

/** Transactions from 1 January of `fromYear`, or why they couldn't be read. Rejects if `signal`
 *  stops it between requests. */
export function readOlderTransactions(
  db: Db,
  service: BudgetApiService,
  fromYear: number,
  signal?: AbortSignal,
) {
  const from: CalendarDate = `${fromYear}-01-01`;
  return fromApp(db, service, async (client) => ({
    from,
    transactions: await client.getTransactions(from, signal),
  }));
}

/** `readOlderTransactions`, where a request's calls on its own db share one fetch per app and
 *  year. */
export function olderTransactions(
  ctx: AppHistoryCtx,
  service: BudgetApiService,
  fromYear: number,
) {
  const run = () => readOlderTransactions(ctx.db, service, fromYear);
  return ctx.db === ctx.scope.db
    ? ctx.scope.share(`budgetApp.older:${service}:${fromYear}`, run)
    : run();
}
