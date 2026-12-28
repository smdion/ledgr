/** Which stored budget-app accounts feed Net Worth's balances, for a past day's balances
 *  (`linkedBalancesOn`). Reads the last sync's copy, never the budget app. */
import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import type { ActiveBudgetApi } from "@/lib/budget-api/types";
import { transactionsCachedFrom } from "@/lib/budget-api/cache-shapes";
import { parseAppSettings } from "@/lib/pure/household/app-settings";
import type { LinkedAccounts } from "@/lib/pure/net-worth/linked-balances";
import {
  accountsCountedAs,
  isCashAccount,
  isPullMapping,
} from "@/lib/pure/sync/account-mapping";
import { loansFedBySimplefin } from "@/server/services/sync/loan-feed";
import { calendarDateOf } from "@/lib/utils/calendar-date";

/** Null with no active budget app, or before its first sync. */
export async function loadLinkedAccounts(
  db: Db,
  settings: { key: string; value: unknown }[],
  service: ActiveBudgetApi,
): Promise<LinkedAccounts | null> {
  if (service === "none") return null;
  const { cacheGet } = await import("@/lib/budget-api");
  const [accounts, transactions] = await Promise.all([
    cacheGet(db, service, "accounts"),
    cacheGet(db, service, "transactions"),
  ]);
  if (!accounts || !transactions) return null;

  const [connections, debtRows, assetItems, closes, fedLoans] =
    await Promise.all([
      db
        .select({
          service: schema.apiConnections.service,
          mappings: schema.apiConnections.accountMappings,
        })
        .from(schema.apiConnections),
      db.select().from(schema.debts).orderBy(asc(schema.debts.id)),
      db
        .select()
        .from(schema.otherAssetItems)
        .orderBy(
          asc(schema.otherAssetItems.year),
          asc(schema.otherAssetItems.id),
        ),
      db
        .select({
          year: schema.yearCloseRecords.year,
          recordedOn: schema.yearCloseRecords.recordedOn,
        })
        .from(schema.yearCloseRecords),
      loansFedBySimplefin(db),
    ]);

  const mappings =
    connections.find((c) => c.service === service)?.mappings ?? [];
  const pulled = mappings.filter(isPullMapping);
  // The cash `getEffectiveCash` counts today, with the accounts closed since.
  const mappedCash = accountsCountedAs(mappings, "cash");
  const detectedCash = accounts.data.filter(isCashAccount);
  let cash: string[] | null = null;
  if (mappedCash.length > 0) cash = mappedCash;
  else if (detectedCash.some((a) => !a.closed))
    cash = detectedCash.map((a) => a.id);

  const assetNames = new Map(assetItems.map((a) => [a.id, a.name]));
  const byLoan = (kind: "loanBalance" | "propertyValue") =>
    new Map(
      pulled.flatMap((m) =>
        m.loanId != null && m.loanMapType === kind
          ? [[m.loanId, m.remoteAccountId] as const]
          : [],
      ),
    );
  return {
    history: {
      balances: new Map(accounts.data.map((a) => [a.id, a.balance])),
      transactions: transactions.data,
      fetchedOn: calendarDateOf(accounts.fetchedAt),
      coversFrom: transactionsCachedFrom(transactions.fetchedAt),
    },
    cash,
    creditCards: accountsCountedAs(mappings, "creditCard"),
    debts: new Map(
      pulled.flatMap((m) =>
        m.debtId != null ? [[m.debtId, m.remoteAccountId] as const] : [],
      ),
    ),
    loans: byLoan("loanBalance"),
    homes: byLoan("propertyValue"),
    assets: new Map(
      pulled.flatMap((m) => {
        const name = m.assetId != null ? assetNames.get(m.assetId) : undefined;
        return name === undefined ? [] : [[name, m.remoteAccountId] as const];
      }),
    ),
    debtRows,
    typedLiabilities: parseAppSettings(settings)(
      "current_other_liabilities",
      0,
    ),
    loansFedBySimplefin: fedLoans,
    assetItems,
    closedOn: new Map(closes.map((c) => [c.year, c.recordedOn])),
  };
}
