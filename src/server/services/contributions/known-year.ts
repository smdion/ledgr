/** What is in so far this year, as every limit reads it: the same whoever looks. */
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { addMoney } from "@/lib/pure/contributions/account-money-shares";
import type { KnownYear } from "@/lib/pure/contributions/year-so-far";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import type { Reads } from "@/server/data/request-scope";
import { loadLiveContributions } from "@/server/services/investments/live-contributions";
import type { DbOrTx } from "@/lib/db";

type LiveMoney = Awaited<ReturnType<typeof loadLiveContributions>>;

/** Each account with a record this year: its money in, a recorded $0 too, and the part of it that is
 *  estimated. */
export const moneyByAccount = ({ accounts }: Pick<LiveMoney, "accounts">) =>
  new Map(
    accounts.map(
      ({ performanceAccountId, recorded, estimated }) =>
        [
          performanceAccountId,
          { money: addMoney(recorded, estimated), estimated },
        ] as const,
    ),
  );

/** The year's money through `asOf`, feeds included. `hasEnded`: the year is over, or being closed
 *  on its last day. */
export function loadKnownYear(
  db: DbOrTx,
  asOf: Date,
  reads: Reads,
  hasEnded = false,
): Promise<KnownYear> {
  const key = `known-year:${calendarDateOf(asOf)}:${hasEnded}`;
  return reads.share(key, async () => {
    const [live, { everyRow, closed, unknown }] = await Promise.all([
      loadLiveContributions(db, asOf, reads, hasEnded),
      getActiveContributionAccountsByType(reads, asOf),
    ]);
    return {
      hasEnded,
      accounts: moneyByAccount(live),
      unlinked: live.unlinked,
      contributedThrough: live.contributedThrough,
      everyRow,
      leftOut: [...closed, ...unknown],
    };
  });
}
