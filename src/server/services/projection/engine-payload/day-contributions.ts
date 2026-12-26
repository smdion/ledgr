/** The engine payload's contribution rows that count on its day. */
import { byAccountOpen } from "@/lib/pure/contributions/closed-accounts";
import type { listActiveContributionRowsByType } from "@/server/data/contribution-accounts";

type RowsRead = Awaited<ReturnType<typeof listActiveContributionRowsByType>>;

/** `data` with only the contribution rows that count on `asOf` (`byAccountOpen`). */
export function contributionsOn<
  D extends {
    contributionAccounts: RowsRead;
    allJobs: readonly { id: number; endDate: string | null }[];
  },
>(data: D, asOf: Date): D {
  const { known, unknown, closedAccountIds } = data.contributionAccounts;
  const on = <R extends RowsRead["unknown"][number]>(rows: readonly R[]) =>
    byAccountOpen(rows, closedAccountIds, data.allJobs, asOf).counting;
  return {
    ...data,
    contributionAccounts: {
      known: on(known),
      unknown: on(unknown),
      closedAccountIds,
    },
  };
}
