"use client";

import { useState } from "react";
import { budgetSummaryRows } from "@/lib/pure/budget/summary-rows";
import type { BudgetSummaryRowId } from "@/lib/pure/budget/summary-rows.types";
import type { PayrollBreakdown, ColumnResult, SinkingFundLine } from "./types";
import { BudgetSummaryHeader } from "./budget-summary-header";
import { SummaryTableRow } from "./budget-summary-table-row";

type BudgetSummaryTableProps = {
  cols: string[];
  activeColumn: number;
  onSetActiveColumn: (col: number) => void;
  allColumnResults: ColumnResult[];
  payrollBreakdowns: (PayrollBreakdown | null)[];
  columnMonths: number[] | null;
  apiLinkedColumnIndex?: number | null;
  apiService?: string | null;
  sinkingFunds?: SinkingFundLine[];
  nameColWidth?: number;
  /** Name of the budget profile whose savings allocations feed this row —
   *  shown once in the row header rather than repeated per line item. */
  savingsProfileName?: string;
};

export function BudgetSummaryTable({
  cols,
  activeColumn,
  onSetActiveColumn,
  allColumnResults,
  payrollBreakdowns,
  columnMonths,
  apiLinkedColumnIndex,
  apiService,
  sinkingFunds,
  nameColWidth,
  savingsProfileName,
}: BudgetSummaryTableProps) {
  const [openRows, setOpenRows] = useState<ReadonlySet<BudgetSummaryRowId>>(
    () => new Set(),
  );
  const toggle = (id: BudgetSummaryRowId) =>
    setOpenRows((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // One pay for every column: each column's breakdown is the same paycheck.
  const payroll = payrollBreakdowns.find((b) => b !== null) ?? null;
  const rows = payroll
    ? budgetSummaryRows({
        payroll,
        columns: allColumnResults,
        columnMonths,
        sinkingFunds,
      })
    : [];
  const isWeighted = columnMonths !== null && columnMonths.length > 0;

  return (
    <div className="mb-3 overflow-x-auto">
      {isWeighted && (
        <p className="text-caption text-faint mb-1.5">
          Each column shows{" "}
          <span className="text-secondary font-medium">
            its own monthly amount
          </span>{" "}
          — e.g. what Traveling costs during its 1 month.{" "}
          <span className="text-secondary font-medium">Blended</span> is the
          weighted average across all 12 months — a typical month.
        </p>
      )}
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
              onToggle={() => toggle(row.id)}
              cols={cols}
              budgetNote={payroll?.budgetNote ?? ""}
              savingsProfileName={savingsProfileName}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
