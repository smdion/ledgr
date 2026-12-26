"use client";

/** The Budget summary: the rows of budgetSummaryRows as stacked cards below
 *  md and as the table from md up, sharing which rows are open. */
import { useState } from "react";
import { budgetSummaryRows } from "@/lib/pure/budget/summary-rows";
import type { BudgetSummaryRowId } from "@/lib/pure/budget/summary-rows.types";
import type { PayrollBreakdown, ColumnResult, SinkingFundLine } from "./types";
import { BudgetSummaryCards } from "./budget-summary-cards";
import { BudgetSummaryTable } from "./budget-summary-table";

type BudgetSummaryProps = {
  cols: string[];
  activeColumn: number;
  /** Absent for a viewer without Budget access: the column can't be picked. */
  onSetActiveColumn?: (col: number) => void;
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

export function BudgetSummary(props: BudgetSummaryProps) {
  const { cols, allColumnResults, payrollBreakdowns, columnMonths } = props;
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
        sinkingFunds: props.sinkingFunds,
      })
    : [];
  const isWeighted = columnMonths !== null && columnMonths.length > 0;
  const shared = {
    rows,
    cols,
    isWeighted,
    columnMonths,
    activeColumn: props.activeColumn,
    onSetActiveColumn: props.onSetActiveColumn,
    apiService: props.apiService,
    apiLinkedColumnIndex: props.apiLinkedColumnIndex,
    openRows,
    onToggle: toggle,
    budgetNote: payroll?.budgetNote ?? "",
    savingsProfileName: props.savingsProfileName,
  };

  return (
    <>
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
      <BudgetSummaryCards {...shared} />
      <BudgetSummaryTable {...shared} nameColWidth={props.nameColWidth} />
    </>
  );
}
