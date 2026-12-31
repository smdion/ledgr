import {
  accountsCountedAs,
  cashAccountIds,
} from "@/lib/pure/sync/account-mapping";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { parseAppSettings } from "@/lib/pure/household/app-settings";
import type { BudgetApiService, ActiveBudgetApi } from "@/lib/budget-api/types";
import type { Db } from "@/lib/db";

/** No TTL — cached YNAB data is kept until the user manually triggers a resync. */
const BUDGET_CACHE_MAX_AGE_MS = undefined;

/** The service's account links and its cached accounts (null before its first sync). */
async function linksAndAccounts(db: Db, service: BudgetApiService) {
  const { cacheGet } = await import("@/lib/budget-api");
  const [conn] = await db
    .select({ accountMappings: schema.apiConnections.accountMappings })
    .from(schema.apiConnections)
    .where(eq(schema.apiConnections.service, service));
  const cached = await cacheGet(
    db,
    service,
    "accounts",
    BUDGET_CACHE_MAX_AGE_MS,
  );
  return { mappings: conn?.accountMappings ?? [], cached };
}

/** The accounts' balances summed. `missing`: those the budget app doesn't list, left out. */
function sumBalances(
  ids: readonly string[],
  accounts: readonly { id: string; balance: number }[],
  amount: (balance: number) => number,
): { total: number; missing: number } {
  const byId = new Map(accounts.map((a) => [a.id, a.balance]));
  return {
    total: ids.reduce((sum, id) => sum + amount(byId.get(id) ?? 0), 0),
    missing: ids.filter((id) => !byId.has(id)).length,
  };
}

/** Effective cash: the active service's cash accounts (`cashAccountIds`) from cache, else manual
 *  `current_cash` from app_settings. */
export async function getEffectiveCash(
  db: Db,
  settings: { key: string; value: unknown }[],
  /** Pass when the caller already resolved it, to skip re-querying; omit to resolve here. */
  activeBudgetApi?: ActiveBudgetApi,
): Promise<{
  cash: number;
  /** False when there is no cash figure at all: totals count $0, and the figure is missing. */
  cashEntered: boolean;
  source: BudgetApiService | "manual";
  cacheAgeDays: number | null;
  /** Mapped cash accounts the budget app doesn't list. */
  missingAccounts: number;
}> {
  const { getActiveBudgetApi } = await import("@/lib/budget-api");
  const active = activeBudgetApi ?? (await getActiveBudgetApi(db));

  if (active !== "none") {
    const { mappings, cached } = await linksAndAccounts(db, active);
    const ids = cached ? cashAccountIds(mappings, cached.data) : [];
    // No fetched accounts, or none that hold cash, falls through to the manual
    // figure — never $0 from the API.
    if (cached && ids.length > 0) {
      // Cash keeps its sign: an overdrawn checking account takes from it.
      const { total, missing } = sumBalances(ids, cached.data, (b) => b);
      return {
        cash: total,
        cashEntered: true,
        source: active,
        cacheAgeDays: Math.floor(
          (Date.now() - cached.fetchedAt.getTime()) / 86_400_000,
        ),
        missingAccounts: missing,
      };
    }
  }

  return {
    cash: parseAppSettings(settings)("current_cash", 0),
    cashEntered: settings.some((s) => s.key === "current_cash"),
    source: "manual",
    cacheAgeDays: null,
    missingAccounts: 0,
  };
}

/**
 * Credit-card debt from "Credit Card" mappings only (neither app marks a card reliably);
 * none with no app or no mapped card. `missing`: mapped cards the app lacks, not in `total`.
 */
export async function getEffectiveCreditCardDebt(
  db: Db,
  /** See getEffectiveCash's matching param. */
  activeBudgetApi?: ActiveBudgetApi,
): Promise<{ total: number; missing: number }> {
  const { getActiveBudgetApi } = await import("@/lib/budget-api");
  const active = activeBudgetApi ?? (await getActiveBudgetApi(db));
  if (active === "none") return { total: 0, missing: 0 };
  const { mappings, cached } = await linksAndAccounts(db, active);
  const cards = accountsCountedAs(mappings, "creditCard");
  // A card's balance is what's owed, whichever sign the budget app uses.
  return sumBalances(cards, cached?.data ?? [], Math.abs);
}
