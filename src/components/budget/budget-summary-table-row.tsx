/** One Budget summary table row and, when open, its breakdown lines. */
import type { BudgetSummaryRow } from "@/lib/pure/budget/summary-rows.types";
import {
  OVER_WARNING_COLOUR,
  SUMMARY_LOOK,
  SummaryRowName,
  lineColour,
  lineName,
  overWarning,
  signColour,
  summaryFigure,
} from "./budget-summary-looks";

const BLENDED_CELL =
  "text-right py-1 px-2 tabular-nums font-semibold bg-surface-sunken/60";
const LINE_CELL = "text-caption px-2 py-0.5 text-right tabular-nums";
const BLENDED_LINE_CELL = `${LINE_CELL} bg-surface-sunken/60`;

/** A figure cell's colour: Savings by its sign, the rest by the row. */
function figureColour(row: BudgetSummaryRow, value: number, blended: boolean) {
  const look = SUMMARY_LOOK[row.id];
  if (look.signed) return signColour(value);
  return blended ? look.blended : "";
}

export function SummaryTableRow({
  row,
  open,
  onToggle,
  cols,
  budgetNote,
  savingsProfileName,
}: {
  row: BudgetSummaryRow;
  open: boolean;
  onToggle: () => void;
  cols: string[];
  budgetNote: string;
  savingsProfileName: string | undefined;
}) {
  const look = SUMMARY_LOOK[row.id];
  const opens = row.lines.length > 0;
  return (
    <>
      <tr
        className={`${look.row} ${opens ? "hover:bg-surface-sunken cursor-pointer" : ""}`}
        onClick={opens ? onToggle : undefined}
      >
        <td className={look.name}>
          <SummaryRowName
            row={row}
            open={open}
            budgetNote={budgetNote}
            savingsProfileName={savingsProfileName}
          />
        </td>
        {row.columns.map((value, i) => {
          const over = row.over?.columns[i] ?? null;
          return (
            <td
              key={cols[i]}
              className={`${look.figure} text-right tabular-nums ${figureColour(row, value, false)}`}
            >
              {summaryFigure(row.id, value)}
              {over !== null && (
                <div
                  className={`text-micro mt-0.5 leading-tight ${OVER_WARNING_COLOUR}`}
                >
                  {overWarning(over, true)}
                </div>
              )}
            </td>
          );
        })}
        {row.blended !== null && (
          <td
            className={`${BLENDED_CELL} ${figureColour(row, row.blended, true)}`}
          >
            {summaryFigure(row.id, row.blended)}
            {row.over?.blended != null && (
              <div
                className={`text-micro mt-0.5 leading-tight font-normal ${OVER_WARNING_COLOUR}`}
              >
                {overWarning(row.over.blended, false)}
              </div>
            )}
          </td>
        )}
      </tr>
      {open &&
        row.lines.map((line) => (
          <tr
            key={line.key}
            className="border-subtle bg-surface-sunken/50 border-b"
          >
            <td className="text-faint text-caption py-0.5 pr-3 pl-8">
              {lineName(line.label)}
            </td>
            {line.columns.map((value, i) => (
              <td
                key={cols[i]}
                className={`${LINE_CELL} ${lineColour(row, line.label, value)}`}
              >
                {summaryFigure(row.id, value)}
              </td>
            ))}
            {line.blended !== null && (
              <td
                className={`${BLENDED_LINE_CELL} ${lineColour(row, line.label, line.blended)}`}
              >
                {summaryFigure(row.id, line.blended)}
              </td>
            )}
          </tr>
        ))}
    </>
  );
}
