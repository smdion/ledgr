/** The Portfolio Snapshot the page's runs start from; nothing to pick with fewer than two, unless
 *  the saved pick can't be read: the plan waits on that, and Reset clears it. In Adjust on the
 *  Projection tab, above the content on the other two. */
import { Button } from "@/components/ui/button";
import { SHOWING_LINE_LABELS } from "@/lib/config/display-labels/retirement-projection";
import type { RouterOutputs } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";

const LABEL = SHOWING_LINE_LABELS.snapshot;

export function SnapshotPicker({
  snapshots,
  snapshotId,
  unreadable,
  setSnapshotId,
  admin,
}: {
  snapshots: RouterOutputs["netWorth"]["listSnapshotTotals"];
  snapshotId: number | null;
  /** A pick is saved that isn't an id. */
  unreadable: boolean;
  setSnapshotId: (id: number | null) => void;
  admin: boolean;
}) {
  if (snapshots.length <= 1 && !unreadable) return null;
  return (
    <div className="flex items-center gap-2 print:hidden">
      <label className="text-muted text-xs">{LABEL}:</label>
      <select
        aria-label={LABEL}
        className="bg-surface-elevated text-primary rounded border px-2 py-1 text-xs"
        disabled={!admin}
        value={snapshotId ?? ""}
        onChange={(e) =>
          setSnapshotId(e.target.value ? Number(e.target.value) : null)
        }
      >
        <option value="">Latest</option>
        {[...snapshots].reverse().map((s) => (
          <option key={s.id} value={s.id}>
            {s.date} — {formatCurrency(s.total)}
          </option>
        ))}
      </select>
      {admin && (snapshotId != null || unreadable) && (
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setSnapshotId(null)}
          className="text-caption underline"
        >
          Reset to latest
        </Button>
      )}
    </div>
  );
}
