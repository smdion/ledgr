import type { useSnapshotSyncPending } from "@/components/portfolio/use-snapshot-sync-pending";
import type { usePortfolioSnapshotMutations } from "@/components/portfolio/use-portfolio-snapshot-mutations";
import { formatDate } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SyncPendingCallout } from "./sync-pending-callout";
import type { Dispatch, SetStateAction } from "react";

export type PortfolioSyncBannerProps = {
  canEdit: boolean;
  clearSyncPending: () => void;
  resyncPush: ReturnType<typeof usePortfolioSnapshotMutations>["resyncPush"];
  syncPending: ReturnType<typeof useSnapshotSyncPending>["pending"];
  syncPendingSnapshot: (snapshotId: number) => Promise<void>;
  syncServiceLabel: string;
};

/** The banner for balance edits not yet pushed to the budget app. */
export function PortfolioSyncBanner({
  canEdit,
  clearSyncPending,
  resyncPush,
  syncPending,
  syncPendingSnapshot,
  syncServiceLabel,
}: PortfolioSyncBannerProps) {
  return (
    <>
      {canEdit && syncPending && (
        <SyncPendingCallout
          isPending={resyncPush.isPending}
          onDismiss={clearSyncPending}
          onSync={() => void syncPendingSnapshot(syncPending.snapshotId)}
          service={syncServiceLabel}
        >
          {syncPending.count} balance change
          {syncPending.count === 1 ? "" : "s"} on the{" "}
          {formatDate(syncPending.snapshotDate, "medium")} snapshot{" "}
          {syncPending.count === 1 ? "hasn't" : "haven't"} been pushed to{" "}
          {syncServiceLabel} yet.
        </SyncPendingCallout>
      )}
    </>
  );
}

export type PortfolioHeaderProps = {
  canEdit: boolean;
  setShowChart: Dispatch<SetStateAction<boolean>>;
  setShowNewSnapshot: Dispatch<SetStateAction<boolean>>;
  setShowQuickLook: Dispatch<SetStateAction<boolean>>;
  showChart: boolean;
  showQuickLook: boolean;
  snapshotDate: string | null | undefined;
};

/** The page header, with the Quick Look, chart and new-snapshot buttons. */
export function PortfolioHeader({
  canEdit,
  setShowChart,
  setShowNewSnapshot,
  setShowQuickLook,
  showChart,
  showQuickLook,
  snapshotDate,
}: PortfolioHeaderProps) {
  return (
    <PageHeader
      title="Portfolio Snapshots"
      subtitle={
        snapshotDate ? `Last snapshot: ${formatDate(snapshotDate)}` : undefined
      }
    >
      <span className="inline-flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setShowQuickLook(!showQuickLook)}
        >
          {showQuickLook ? "Hide Stats" : "Quick Look"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setShowChart(!showChart)}
        >
          {showChart ? "Hide Chart" : "Chart"}
        </Button>
        {canEdit && (
          <Button type="button" onClick={() => setShowNewSnapshot(true)}>
            New Snapshot
          </Button>
        )}
      </span>
    </PageHeader>
  );
}
