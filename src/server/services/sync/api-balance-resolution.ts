/** The budget app's account balances by remote account id, from the cache or a live fetch. */

import type { BudgetAccount, BudgetApiService } from "@/lib/budget-api";
import { cacheGet } from "@/lib/budget-api";
import type { Db } from "@/lib/db";

/** Fetch cached BudgetAccount[] and build a remoteId → balance map.  Returns null when the cache is empty. */
export async function getApiAccountBalanceMap(
  db: Db,
  service: BudgetApiService,
): Promise<Map<string, number> | null> {
  const cached = await cacheGet(db, service, "accounts");
  if (!cached) return null;
  return getApiAccountBalanceMapFromAccounts(cached.data);
}

/** Pure variant — accepts an already-fetched BudgetAccount[] (e.g. from a live API call). */
export function getApiAccountBalanceMapFromAccounts(
  accounts: BudgetAccount[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const a of accounts) map.set(a.id, a.balance);
  return map;
}
