/** The budget summary's Savings row, read from the summary's rows. */
import { budgetSummaryRows } from "@/lib/pure/budget/summary-rows";
import type { PayrollBreakdown, ColumnResult, SinkingFundLine } from "./types";
import { SummaryTableRow } from "./budget-summary-table-row";

export function SavingsSummaryRow({
  payrollBreakdowns,
  allColumnResults,
  columnMonths,
  sinkingFunds,
  open,
  onToggle,
  cols,
  savingsProfileName,
}: {
  payrollBreakdowns: (PayrollBreakdown | null)[];
  allColumnResults: ColumnResult[];
  columnMonths: number[] | null;
  sinkingFunds: SinkingFundLine[] | undefined;
  open: boolean;
  onToggle: () => void;
  cols: string[];
  savingsProfileName: string | undefined;
}) {
  // One pay for every column: each column's breakdown is the same paycheck.
  const payroll = payrollBreakdowns.find((b) => b !== null) ?? null;
  if (!payroll) return null;
  return budgetSummaryRows({
    payroll,
    columns: allColumnResults,
    columnMonths,
    sinkingFunds,
  })
    .filter((row) => row.id === "savings")
    .map((row) => (
      <SummaryTableRow
        key={row.id}
        row={row}
        open={open}
        onToggle={onToggle}
        cols={cols}
        budgetNote={payroll.budgetNote}
        savingsProfileName={savingsProfileName}
      />
    ));
}
