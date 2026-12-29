/** Each tracked account's money in so far this year, as a year's contribution rates count it. */
import type { Db } from "@/lib/db";
import { accountTotal } from "@/lib/pure/contributions/account-money-shares";
import type { AccountSoFar } from "@/lib/pure/net-worth/contribution-rate";
import { listPerformanceAccounts } from "@/server/data/account-names";
import type { RequestScope } from "@/server/data/request-scope";
import { loadLiveContributions } from "@/server/services/investments/live-contributions";

/**
 * The one money-in-so-far figure (`loadLiveContributions`), by account. None when no year in `rows`
 * is in progress. A contribution linked to no tracked account is left out: a closed year's record
 * has no such money, so the two years would not compare.
 */
export async function loadAccountsSoFar(
  { db, scope }: { db: Db; scope: RequestScope },
  rows: readonly ({ isCurrent: boolean } | null)[],
): Promise<AccountSoFar[]> {
  if (!rows.some((row) => row?.isCurrent)) return [];
  const [{ accounts }, tracked] = await Promise.all([
    loadLiveContributions(db, scope.asOf, scope, scope.can("portfolio")),
    scope.load(listPerformanceAccounts),
  ]);
  const typeOf = new Map(tracked.map((a) => [a.id, a.accountType]));
  return accounts.map(({ performanceAccountId, recorded, estimated }) => ({
    accountType: typeOf.get(performanceAccountId)!,
    money: accountTotal(recorded) + accountTotal(estimated),
    estimated: accountTotal(estimated),
  }));
}
