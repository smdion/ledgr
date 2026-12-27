/** Says which snapshot a new one starts from, when that isn't the latest, and when its date
 *  takes no linked balances. */
import { formatDate } from "@/lib/utils/format";

export function SnapshotStartNote({
  start,
  latest,
  hasBlankStarts,
  takesLinked,
}: {
  /** The last snapshot on or before the chosen date. */
  start: { id: number; snapshotDate: string } | undefined;
  latest: { id: number } | undefined;
  /** Some accounts aren't in `start`. */
  hasBlankStarts: boolean;
  takesLinked: boolean;
}) {
  const startsEarlier = latest !== undefined && start?.id !== latest.id;
  if (takesLinked && !startsEarlier) return null;
  return (
    <div className="text-muted space-y-1 text-xs">
      {startsEarlier && (
        <p>
          {start
            ? `Starts from your ${formatDate(start.snapshotDate, "medium")} snapshot, the last one on or before this date.`
            : "You have no snapshot on or before this date."}
          {hasBlankStarts &&
            " Accounts it can't fill in are blank: enter each balance on that day. An account left blank isn't saved."}
        </p>
      )}
      {!takesLinked && (
        <p>
          This date is before today. SimpleFIN and budget apps know only
          today&apos;s balances, so Ledgr takes none from them and sends none to
          your budget app. Enter each balance on that day.
        </p>
      )}
    </div>
  );
}
