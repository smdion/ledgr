import { HelpTip } from "@/components/ui/help-tip";
import { SectionHeading } from "@/components/ui/section-heading";

export type OverridesHeaderProps = {
  /** Opens or closes the wizard; absent where this viewer can add no change. */
  onToggle?: () => void;
  showWizard: boolean;
  activeCount: number;
};

export function OverridesHeader({
  onToggle,
  showWizard,
  activeCount,
}: OverridesHeaderProps) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <SectionHeading>Changes by year</SectionHeading>
        <HelpTip
          text={`Change contributions, withdrawals, salary, budget, or add lump sums at specific future years. A lump sum happens once, in its year. In retirement, one for a Retirement brokerage pays that year's spending first, and the rest goes into the account. If your strategy sets the withdrawal from your balance, all of it goes into the account, unless "Social Security comes out of this amount" is on. Every other change carries forward until the next change.`}
        />
        {activeCount > 0 && (
          <span className="text-caption text-faint">{activeCount} active</span>
        )}
      </div>
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
            showWizard
              ? "bg-surface-strong text-muted hover:text-primary"
              : "bg-indigo-600 text-white hover:bg-indigo-700"
          }`}
        >
          {showWizard ? "Cancel" : "+ Add a change"}
        </button>
      )}
    </div>
  );
}

export type OverrideListProps = {
  allOverrides: {
    id: string;
    year: number;
    phase: "pre" | "post" | "life";
    type: string;
    summary: string;
    color: string;
    /** A row an older version saved that no figure reads: listed, not counted as active. */
    doesNothing?: true;
    /** Absent where this viewer can't delete it. */
    onDelete?: () => void;
    onEdit?: () => void;
  }[];
};

export function OverrideList({ allOverrides }: OverrideListProps) {
  if (allOverrides.length === 0) return null;
  return (
    <div className="space-y-1">
      {allOverrides.map((item) => (
        <div
          key={item.id}
          className={`flex items-center justify-between rounded px-3 py-1.5 text-xs ${
            item.color === "emerald"
              ? "bg-emerald-50 text-emerald-800"
              : item.color === "amber"
                ? "bg-amber-50 text-amber-800"
                : item.color === "blue"
                  ? "bg-blue-50 text-blue-800"
                  : "bg-indigo-50 text-indigo-800"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 font-semibold">{item.year}</span>
            <span
              className={`text-micro shrink-0 rounded px-1.5 py-0.5 font-medium ${
                item.color === "emerald"
                  ? "bg-emerald-100 text-emerald-700"
                  : item.color === "amber"
                    ? "bg-amber-100 text-amber-800"
                    : item.color === "blue"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-indigo-100 text-indigo-700"
              }`}
            >
              {item.type}
            </span>
            <span className="truncate">{item.summary}</span>
          </div>
          <span className="ml-2 flex shrink-0 items-center gap-1">
            {item.onEdit && (
              <button
                type="button"
                className="text-muted hover:text-primary"
                onClick={item.onEdit}
                aria-label="Edit"
              >
                &#9998;
              </button>
            )}
            {item.onDelete && (
              <button
                type="button"
                className="text-muted hover:text-red-700"
                onClick={item.onDelete}
                aria-label="Delete"
              >
                ×
              </button>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
