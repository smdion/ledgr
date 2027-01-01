"use client";

/** Snapshot-level mutations for the Portfolio page. */
import { trpc } from "@/lib/trpc";

export function usePortfolioSnapshotMutations() {
  const deleteSnapshot = trpc.netWorth.portfolioSnapshots.delete.useMutation();

  const resyncPush = trpc.sync.resyncPortfolioPush.useMutation();

  /** Edit one account's balance on the latest snapshot (non-finalized year only;
   *  the server rejects otherwise). The server re-derives that year's performance
   *  and resyncs to the budget API (`apiSyncResult`). */
  const updateAccountBalance =
    trpc.netWorth.portfolioSnapshots.updateAccount.useMutation();

  return {
    deleteSnapshot,
    resyncPush,
    updateAccountBalance,
  };
}
