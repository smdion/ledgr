"use client";

import { useState } from "react";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Button, IconButton } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { SectionHeading } from "@/components/ui/section-heading";
import { BUDGET_TIPS } from "@/lib/config/display-labels/budget-help";
import { confirm } from "@/components/ui/confirm-dialog";

type BudgetModeManagerProps = {
  cols: string[];
  onRenameColumn: (colIndex: number, label: string) => void;
  onRemoveColumn: (colIndex: number) => void;
  onAddColumn: (label: string) => void;
  addColumnPending: boolean;
  columnMonths?: number[] | null;
  onUpdateColumnMonths?: (months: number[] | null) => void;
};

/** The × that removes a column, after the user confirms. */
function RemoveColumnButton({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <IconButton
      variant="danger-ghost"
      size="xs"
      onClick={async () => {
        if (
          await confirm(
            `Remove the "${label}" column? All its amounts will be deleted.`,
            "Remove column",
          )
        ) {
          onRemove();
        }
      }}
      aria-label="Remove column"
    >
      ×
    </IconButton>
  );
}

export function BudgetModeManager({
  cols,
  onRenameColumn,
  onRemoveColumn,
  onAddColumn,
  addColumnPending,
  columnMonths,
  onUpdateColumnMonths,
}: BudgetModeManagerProps) {
  const [newModeName, setNewModeName] = useState("");
  const [monthDrafts, setMonthDrafts] = useState<Record<number, string>>({});

  const isWeighted = !!columnMonths && columnMonths.length > 0;
  const canWeight = cols.length > 1 && onUpdateColumnMonths;

  const monthValueFor = (index: number) =>
    monthDrafts[index] ?? String(columnMonths?.[index] ?? 0);

  const commitMonths = (index: number, value: string) => {
    const parsed = Number(value);
    const base =
      columnMonths && columnMonths.length === cols.length
        ? [...columnMonths]
        : cols.map(() => 0);
    base[index] = isNaN(parsed) ? 0 : Math.max(0, parsed);
    onUpdateColumnMonths?.(base);
    setMonthDrafts((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const monthsSum =
    columnMonths?.reduce((s, m, i) => {
      const draft = monthDrafts[i];
      return s + (draft !== undefined ? Number(draft) || 0 : m);
    }, 0) ?? 0;

  return (
    <div className="bg-surface-sunken mb-4 rounded-lg border p-3">
      <SectionHeading as="h3" className="mb-2">
        Budget Columns
        <HelpTip text={BUDGET_TIPS.modes} />
      </SectionHeading>
      <div className="space-y-2">
        {cols.map((label, index) => (
          <div key={label} className="flex items-center gap-2">
            <InlineEdit
              value={label}
              onSave={(newLabel) => {
                if (newLabel !== label) onRenameColumn(index, newLabel);
              }}
              formatDisplay={(v) => v}
              parseInput={(v) => v.trim()}
              type="text"
              className="text-sm font-medium"
            />
            {isWeighted && canWeight && (
              <div className="flex items-center gap-1">
                <input
                  aria-label={`Months for ${label}`}
                  type="number"
                  min={0}
                  step="1"
                  value={monthValueFor(index)}
                  onChange={(e) =>
                    setMonthDrafts((prev) => ({
                      ...prev,
                      [index]: e.target.value,
                    }))
                  }
                  onBlur={(e) => commitMonths(index, e.target.value)}
                  className="text-caption bg-surface-primary text-muted w-14 rounded border px-1.5 py-0.5 focus:border-blue-400 focus:outline-none"
                  title="Months per year this column applies — must sum to 12 across all columns"
                />
                <span className="text-caption text-faint">mo</span>
              </div>
            )}
            {cols.length > 1 && (
              <RemoveColumnButton
                label={label}
                onRemove={() => onRemoveColumn(index)}
              />
            )}
          </div>
        ))}
      </div>
      {canWeight && (
        <div className="text-caption mt-3 flex items-center gap-2">
          <label className="text-muted flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={isWeighted}
              onChange={(e) => {
                if (e.target.checked) {
                  // Start from an even split across modes, rounded so the
                  // sum is exactly 12 (last mode absorbs the remainder).
                  const even = Math.floor(12 / cols.length);
                  const months = cols.map((_, i) =>
                    i === cols.length - 1
                      ? 12 - even * (cols.length - 1)
                      : even,
                  );
                  onUpdateColumnMonths(months);
                } else {
                  onUpdateColumnMonths(null);
                }
              }}
            />
            Weight columns by months/year (e.g. 1mo Traveling + 11mo At Home)
            <HelpTip text={BUDGET_TIPS.weighted} />
          </label>
          {isWeighted && (
            <span
              className={
                monthsSum === 12
                  ? "text-emerald-600"
                  : "font-medium text-red-600"
              }
            >
              {monthsSum}/12 months
              {monthsSum !== 12 && " — must sum to 12"}
            </span>
          )}
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        <input
          aria-label="New column name"
          type="text"
          value={newModeName}
          onChange={(e) => setNewModeName(e.target.value)}
          placeholder="New column name..."
          className="flex-1 rounded border px-2 py-1 text-sm"
          onKeyDown={(e) => {
            if (e.key === "Enter" && newModeName.trim()) {
              onAddColumn(newModeName.trim());
              setNewModeName("");
            }
          }}
        />
        <Button
          size="sm"
          onClick={() => {
            if (newModeName.trim()) {
              onAddColumn(newModeName.trim());
              setNewModeName("");
            }
          }}
          disabled={!newModeName.trim() || addColumnPending}
        >
          Add
        </Button>
      </div>
      <p className="text-caption text-faint mt-2">
        Click a column name to rename it. Each column is a set of amounts.
      </p>
    </div>
  );
}
