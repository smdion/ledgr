/** The budget summary's header row: one column per budget mode, each a
 *  switch that makes its mode the active one. */

import { Badge } from "@/components/ui/badge";
import { CellButton } from "@/components/ui/cell-button";
import { monthsNote } from "./budget-summary-looks";

type BudgetSummaryHeaderProps = {
  nameColWidth: number | undefined;
  cols: string[];
  isWeighted: boolean;
  activeColumn: number;
  /** Absent for a viewer without Budget access: the headers aren't clickable. */
  onSetActiveColumn?: (col: number) => void;
  columnMonths: number[] | null;
  apiService: string | null | undefined;
  apiLinkedColumnIndex: number | null | undefined;
};

export function BudgetSummaryHeader({
  nameColWidth,
  cols,
  isWeighted,
  activeColumn,
  onSetActiveColumn,
  columnMonths,
  apiService,
  apiLinkedColumnIndex,
}: BudgetSummaryHeaderProps) {
  const pick = isWeighted ? undefined : onSetActiveColumn;
  return (
    <thead>
      <tr className="border-strong border-b-2">
        <th
          className="text-muted py-1.5 pr-3 text-left font-medium"
          style={{
            width: nameColWidth ?? 192,
            minWidth: 120,
            maxWidth: 400,
          }}
        />
        {cols.map((label, colIndex) => (
          <th
            key={label}
            className={`min-w-[90px] px-2 py-1.5 text-right font-semibold transition-colors ${
              isWeighted
                ? "text-primary"
                : colIndex === activeColumn
                  ? pick
                    ? "cursor-pointer bg-blue-50 text-blue-700"
                    : "bg-blue-50 text-blue-700"
                  : pick
                    ? "text-primary cursor-pointer hover:text-blue-600"
                    : "text-primary"
            }`}
            onClick={pick ? () => pick(colIndex) : undefined}
            title={
              isWeighted
                ? `${label} — ${monthsNote(columnMonths?.[colIndex] ?? 0)}`
                : colIndex === activeColumn
                  ? `${label} is the active budget column`
                  : pick && `Set ${label} as the active column`
            }
          >
            <CellButton
              enabled={pick !== undefined}
              pressed={colIndex === activeColumn}
            >
              {label}
              {!isWeighted && colIndex === activeColumn && (
                <span className="text-caption ml-1 align-super text-blue-500">
                  ●
                </span>
              )}
              {apiService && apiLinkedColumnIndex === colIndex && (
                <Badge color="blue" case="normal" className="ml-1 align-middle">
                  ⇄ {apiService.toUpperCase()}
                </Badge>
              )}
            </CellButton>
          </th>
        ))}
        {isWeighted && (
          <th
            className="text-primary bg-surface-sunken/60 min-w-[90px] px-2 py-1.5 text-right font-semibold"
            title="Weighted average across columns — what a typical month looks like"
          >
            Blended
          </th>
        )}
      </tr>
    </thead>
  );
}
