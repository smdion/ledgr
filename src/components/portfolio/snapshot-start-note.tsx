/** Says which snapshot a new one starts from, when that isn't the latest. */
import { formatDate } from "@/lib/utils/format";

export function SnapshotStartNote({
  start,
  latest,
  hasBlankStarts,
}: {
  /** The last snapshot on or before the chosen date. */
  start: { id: number; snapshotDate: string } | undefined;
  latest: { id: number } | undefined;
  /** Some accounts aren't in `start`. */
  hasBlankStarts: boolean;
}) {
  if (!latest || start?.id === latest.id) return null;
  return (
    <p className="text-muted text-xs">
      {start
        ? `Starts from your ${formatDate(start.snapshotDate, "medium")} snapshot, the last one on or before this date.`
        : "You have no snapshot on or before this date."}
      {hasBlankStarts &&
        " Accounts it can't fill in are blank: enter each balance on that day. An account left blank isn't saved."}
    </p>
  );
}
