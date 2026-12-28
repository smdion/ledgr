/** The Budget summary on phones: one card per column, the figures stacked
 *  under their names; a weighted budget's Blended card comes first. */
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TextAction } from "@/components/ui/text-action";
import type {
  BudgetSummaryFigures,
  BudgetSummaryRow,
  BudgetSummaryRowId,
} from "@/lib/pure/budget/summary-rows.types";
import {
  OVER_WARNING_COLOUR,
  SUMMARY_LOOK,
  SummaryRowName,
  lineColour,
  lineName,
  monthsNote,
  overWarning,
  signColour,
  summaryFigure,
} from "./budget-summary-looks";

/** One card: a column, or the blended month. */
type SummaryCard = {
  key: string;
  title: string;
  /** The card's figure of a row or line. */
  pick: (figures: BudgetSummaryFigures) => number | null;
  /** How far the sinking funds pass this card's savings, if they do. */
  over: (row: BudgetSummaryRow) => number | null;
  note: string | null;
  column: number | null;
};

function cardsOf(
  cols: string[],
  columnMonths: number[] | null,
  isWeighted: boolean,
): SummaryCard[] {
  const columns = cols.map((label, column): SummaryCard => ({
    key: label,
    title: label,
    pick: (figures) => figures.columns[column] ?? null,
    over: (row) => row.over?.columns[column] ?? null,
    note: isWeighted ? monthsNote(columnMonths?.[column] ?? 0) : null,
    column,
  }));
  if (!isWeighted) return columns;
  const blended: SummaryCard = {
    key: "blended",
    title: "Blended",
    pick: (figures) => figures.blended,
    over: (row) => row.over?.blended ?? null,
    note: "A typical month",
    column: null,
  };
  return [blended, ...columns];
}

function CardRow({
  row,
  card,
  open,
  onToggle,
  budgetNote,
  savingsProfileName,
}: {
  row: BudgetSummaryRow;
  card: SummaryCard;
  open: boolean;
  onToggle: () => void;
  budgetNote: string;
  savingsProfileName: string | undefined;
}) {
  const value = card.pick(row);
  const over = card.over(row);
  const look = SUMMARY_LOOK[row.id];
  return (
    <div className="border-subtle border-t first:border-t-0">
      <div
        className={`flex items-baseline justify-between gap-3 py-1.5 text-sm tabular-nums ${look.bold ? "text-primary font-semibold" : "text-secondary"}`}
      >
        <SummaryRowName
          row={row}
          open={open}
          budgetNote={budgetNote}
          savingsProfileName={savingsProfileName}
          onToggle={onToggle}
        />
        <span className="text-right">
          {value !== null && (
            <span className={look.signed ? signColour(value) : ""}>
              {summaryFigure(row.id, value)}
            </span>
          )}
          {over !== null && (
            <span
              className={`text-micro block font-normal ${OVER_WARNING_COLOUR}`}
            >
              {overWarning(over, card.column !== null)}
            </span>
          )}
        </span>
      </div>
      {open &&
        row.lines.map((line) => {
          const lineValue = card.pick(line);
          return (
            <div
              key={line.key}
              className="text-caption text-faint flex justify-between gap-3 py-0.5 pl-6 tabular-nums"
            >
              <span>{lineName(line.label)}</span>
              {lineValue !== null && (
                <span className={lineColour(row, line.label, lineValue)}>
                  {summaryFigure(row.id, lineValue)}
                </span>
              )}
            </div>
          );
        })}
    </div>
  );
}

export function BudgetSummaryCards({
  rows,
  cols,
  isWeighted,
  columnMonths,
  activeColumn,
  onSetActiveColumn,
  apiService,
  apiLinkedColumnIndex,
  openRows,
  onToggle,
  budgetNote,
  savingsProfileName,
}: {
  rows: BudgetSummaryRow[];
  cols: string[];
  isWeighted: boolean;
  columnMonths: number[] | null;
  activeColumn: number;
  onSetActiveColumn?: (col: number) => void;
  apiService: string | null | undefined;
  apiLinkedColumnIndex: number | null | undefined;
  openRows: ReadonlySet<BudgetSummaryRowId>;
  onToggle: (id: BudgetSummaryRowId) => void;
  budgetNote: string;
  savingsProfileName: string | undefined;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="mb-3 space-y-2.5 md:hidden">
      {cardsOf(cols, columnMonths, isWeighted).map((card) => {
        const active = !isWeighted && card.column === activeColumn;
        const column = card.column;
        return (
          <Card
            key={card.key}
            title={card.title}
            subtitle={card.note ?? undefined}
            className={active ? "ring-2 ring-blue-600" : ""}
            headerRight={
              <span className="flex items-center gap-2">
                {active && (
                  <Badge color="blue" case="normal">
                    Active
                  </Badge>
                )}
                {apiService &&
                  column !== null &&
                  apiLinkedColumnIndex === column && (
                    <Badge color="blue" case="normal">
                      ⇄ {apiService.toUpperCase()}
                    </Badge>
                  )}
                {onSetActiveColumn &&
                  !isWeighted &&
                  !active &&
                  column !== null && (
                    <TextAction
                      tone="link"
                      onClick={() => onSetActiveColumn(column)}
                    >
                      Set active<span className="sr-only"> {card.title}</span>
                    </TextAction>
                  )}
              </span>
            }
          >
            {rows.map((row) => (
              <CardRow
                key={row.id}
                row={row}
                card={card}
                open={openRows.has(row.id)}
                onToggle={() => onToggle(row.id)}
                budgetNote={budgetNote}
                savingsProfileName={savingsProfileName}
              />
            ))}
          </Card>
        );
      })}
    </div>
  );
}
