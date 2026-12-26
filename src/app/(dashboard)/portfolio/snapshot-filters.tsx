import type { RouterOutputs } from "@/lib/trpc";
import type { Dispatch, SetStateAction } from "react";

export type SnapshotFiltersProps = {
  paginatedSnapshots: RouterOutputs["netWorth"]["listSnapshots"];
  setShowAll: Dispatch<SetStateAction<boolean>>;
  setSnapshotDateFrom: Dispatch<SetStateAction<string>>;
  setSnapshotDateTo: Dispatch<SetStateAction<string>>;
  setSnapshotPage: Dispatch<SetStateAction<number>>;
  showAll: boolean;
  snapshotDateFrom: string;
  snapshotDateTo: string;
};

/** The snapshot history's date range filter and Show All toggle. */
export function SnapshotFilters({
  paginatedSnapshots,
  setShowAll,
  setSnapshotDateFrom,
  setSnapshotDateTo,
  setSnapshotPage,
  showAll,
  snapshotDateFrom,
  snapshotDateTo,
}: SnapshotFiltersProps) {
  return (
    <>
      {/* Date range filter + Show All toggle */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">
            From
          </label>
          <input
            aria-label="From"
            type="date"
            value={snapshotDateFrom}
            onChange={(e) => {
              setSnapshotDateFrom(e.target.value);
              setSnapshotPage(1);
            }}
            className="border-strong rounded border px-2 py-1 text-sm"
          />
        </div>
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">
            To
          </label>
          <input
            aria-label="To"
            type="date"
            value={snapshotDateTo}
            onChange={(e) => {
              setSnapshotDateTo(e.target.value);
              setSnapshotPage(1);
            }}
            className="border-strong rounded border px-2 py-1 text-sm"
          />
        </div>
        {(snapshotDateFrom || snapshotDateTo) && (
          <button
            type="button"
            onClick={() => {
              setSnapshotDateFrom("");
              setSnapshotDateTo("");
              setSnapshotPage(1);
            }}
            className="pb-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
          >
            Clear filters
          </button>
        )}
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => {
            setShowAll(!showAll);
            setSnapshotPage(1);
          }}
          className={`pb-1 text-xs font-medium ${showAll ? "text-indigo-600 hover:text-indigo-800" : "text-muted hover:text-secondary"}`}
        >
          {showAll ? "Paginate (52/page)" : "Show all"}
        </button>
        <span className="text-faint pb-1 text-xs">
          {paginatedSnapshots.totalCount} snapshot
          {paginatedSnapshots.totalCount !== 1 ? "s" : ""}
        </span>
      </div>
    </>
  );
}
