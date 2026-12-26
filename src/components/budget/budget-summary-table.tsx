/** The Budget summary as a table, from md up: one column per budget column,
 *  plus Blended for a weighted budget. */
import type {
  BudgetSummaryRow,
  BudgetSummaryRowId,
} from "@/lib/pure/budget/summary-rows.types";
import { BudgetSummaryHeader } from "./budget-summary-header";
import { SummaryTableRow } from "./budget-summary-table-row";

export function BudgetSummaryTable({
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
  nameColWidth,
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
  nameColWidth: number | undefined;
}) {
  return (
    <div className="mb-3 hidden overflow-x-auto md:block">
      <table
        className="w-full border-collapse text-xs"
        style={{ tableLayout: "fixed" }}
      >
        <BudgetSummaryHeader
          nameColWidth={nameColWidth}
          cols={cols}
          isWeighted={isWeighted}
          activeColumn={activeColumn}
          onSetActiveColumn={onSetActiveColumn}
          columnMonths={columnMonths}
          apiService={apiService}
          apiLinkedColumnIndex={apiLinkedColumnIndex}
        />
        <tbody>
          {rows.map((row) => (
            <SummaryTableRow
              key={row.id}
              row={row}
              open={openRows.has(row.id)}
              onToggle={() => onToggle(row.id)}
              cols={cols}
              budgetNote={budgetNote}
              savingsProfileName={savingsProfileName}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
