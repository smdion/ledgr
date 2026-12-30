/** Each tracked account's money in so far this year, as a year's contribution rates count it. */
import type { Db } from "@/lib/db";
import { accountTotal } from "@/lib/pure/contributions/account-money-shares";
import type { AccountSoFar } from "@/lib/pure/net-worth/contribution-rate";
import { listPerformanceAccounts } from "@/server/data/account-names";
import type { RequestScope } from "@/server/data/request-scope";
import { loadLiveContributions } from "@/server/services/investments/live-contributions";
import { sharedBuilds } from "@/server/services/shared-builds";

type Ctx = { db: Db; scope: RequestScope };

// Opening the page again or picking other years reads the same money: kept 5 s, as the year ends
// are, dropped by any write.
const soFarBuilds = sharedBuilds<AccountSoFar[]>(5_000);

/**
 * The one money-in-so-far figure (`loadLiveContributions`), by account. None when no year in `rows`
 * is in progress. A contribution linked to no tracked account is left out: a closed year's record
 * has no such money, so the two years would not compare.
 */
export async function loadAccountsSoFar(
  ctx: Ctx,
  rows: readonly ({ isCurrent: boolean } | null)[],
): Promise<readonly AccountSoFar[]> {
  if (!rows.some((row) => row?.isCurrent)) return [];
  // Feeds count only for a viewer with the portfolio permission, so each kind has its own build.
  const key = `${ctx.scope.today}:${ctx.scope.can("portfolio")}`;
  return soFarBuilds.share(ctx.db, key, () => buildAccountsSoFar(ctx));
}

async function buildAccountsSoFar({ db, scope }: Ctx): Promise<AccountSoFar[]> {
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
