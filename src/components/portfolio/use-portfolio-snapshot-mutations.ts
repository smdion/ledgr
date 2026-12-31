"use client";

/**
 * Snapshot-level mutations for the Portfolio page, and the refresh every path runs after one
 * (`refreshAll`): the plan starts from the latest snapshot, and it makes and ends the year's
 * Performance records.
 */
import { trpc } from "@/lib/trpc";

export function usePortfolioSnapshotMutations() {
  const utils = trpc.useUtils();

  const refreshAll = () => void utils.invalidate();

  const deleteSnapshot = trpc.netWorth.portfolioSnapshots.delete.useMutation({
    onSuccess: refreshAll,
  });

  const resyncPush = trpc.sync.resyncPortfolioPush.useMutation();

  /** Edit one account's balance on the latest snapshot (non-finalized year only;
   *  the server rejects otherwise). The server re-derives that year's performance
   *  and resyncs to the budget API (`apiSyncResult`). */
  const updateAccountBalance =
    trpc.netWorth.portfolioSnapshots.updateAccount.useMutation({
      onSuccess: refreshAll,
    });

  return {
    deleteSnapshot,
    resyncPush,
    updateAccountBalance,
    refreshAll,
  };
}
