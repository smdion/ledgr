import { formatDate } from "@/lib/utils/format";

/** When the page's figures were last updated, under its title. */
export function PerformanceUpdated({
  performanceLastUpdated,
  lastSnapshotDate,
  basisDate,
}: {
  performanceLastUpdated: string | null;
  lastSnapshotDate: string | null;
  basisDate: string | null | undefined;
}) {
  return (
    <div className="flex items-center gap-3">
      {performanceLastUpdated && (
        <span>Performance updated: {formatDate(performanceLastUpdated)}</span>
      )}
      {performanceLastUpdated && lastSnapshotDate && <span>·</span>}
      {lastSnapshotDate && (
        <span>Last snapshot: {formatDate(lastSnapshotDate)}</span>
      )}
      {(performanceLastUpdated || lastSnapshotDate) && basisDate && (
        <span>·</span>
      )}
      {basisDate && <span>Basis updated: {formatDate(basisDate)}</span>}
    </div>
  );
}
