/** How each Budget summary row looks and is named. */
import { formatCurrency } from "@/lib/utils/format";
import { HelpTip } from "@/components/ui/help-tip";
import { StatusDot } from "@/components/ui/badge";
import {
  BUDGET_SUMMARY_ROW_NAMES,
  BUDGET_SUMMARY_ROW_TIPS,
  BUDGET_SUMMARY_TAX_NAMES,
  BUDGET_SUMMARY_UNALLOCATED_NAME,
  takeHomeTip,
} from "@/lib/config/display-labels/budget-help";
import type {
  BudgetSummaryLineLabel,
  BudgetSummaryRow,
  BudgetSummaryRowId,
} from "@/lib/pure/budget/summary-rows.types";
import { RowToggle } from "./budget-summary-row-toggle";

type RowLook = {
  /** The row's own classes (its rule and weight). */
  row: string;
  /** The name cell's padding, weight and colour. */
  name: string;
  /** A figure's padding, weight and colour; Savings colours by sign. */
  figure: string;
  /** The blended figure's colour. */
  blended: string;
  /** A breakdown line's figure colour. */
  line: string;
  /** The figures are money going out, shown with a minus. */
  minus: boolean;
  /** The mark a row shows when it doesn't open. */
  mark:
    | "green-dot"
    | "green-status"
    | "blue-status"
    | "purple-dot"
    | "emerald-dot"
    | null;
};

const TAX_LOOK = {
  row: "border-subtle border-b",
  name: "py-1 pr-3 font-medium text-red-600",
  figure: "px-2 py-1 text-red-600",
  blended: "text-red-600",
  line: "text-red-500",
  minus: true,
  mark: null,
} as const;

export const SUMMARY_LOOK: Record<BudgetSummaryRowId, RowLook> = {
  gross: {
    row: "border-strong border-t-2",
    name: "py-1 pr-3 font-medium text-green-800",
    figure: "px-2 py-1 font-medium text-green-800",
    blended: "text-green-800",
    line: "text-green-700",
    minus: false,
    mark: "green-dot",
  },
  taxes: TAX_LOOK,
  preTax: TAX_LOOK,
  postTax: TAX_LOOK,
  takeHome: {
    row: "border-b",
    name: "py-1 pr-3 font-semibold text-green-700",
    figure: "px-2 py-1 font-semibold text-green-700",
    blended: "text-green-700",
    line: "text-green-600",
    minus: false,
    mark: "green-status",
  },
  essential: {
    row: "border-subtle border-b",
    name: "py-1 pr-3 font-medium text-blue-700",
    figure: "px-2 py-1 text-blue-600",
    blended: "text-blue-600",
    line: "",
    minus: true,
    mark: "blue-status",
  },
  discretionary: {
    row: "border-subtle border-b",
    name: "py-1 pr-3 font-medium text-purple-700",
    figure: "px-2 py-1 text-purple-700",
    blended: "text-purple-700",
    line: "",
    minus: true,
    mark: "purple-dot",
  },
  savings: {
    row: "font-bold",
    name: "py-1.5 pr-3 text-emerald-700",
    figure: "px-2 py-1.5",
    blended: "",
    line: "",
    minus: false,
    mark: "emerald-dot",
  },
};

/** Savings and the unallocated rest colour by sign. */
export function savingsColour(value: number, line: boolean): string {
  if (line) return value >= 0 ? "text-emerald-600" : "text-red-500";
  return value >= 0 ? "text-emerald-700" : "text-red-600";
}

/** A breakdown line's figure colour. */
export function lineColour(
  row: BudgetSummaryRow,
  label: BudgetSummaryLineLabel,
  value: number,
): string {
  if (label.kind === "fund") return "text-amber-500";
  if (label.kind === "unallocated") return savingsColour(value, true);
  return SUMMARY_LOOK[row.id].line;
}

/** A figure as shown: money going out carries a minus. */
export function summaryFigure(id: BudgetSummaryRowId, value: number): string {
  return `${SUMMARY_LOOK[id].minus ? "−" : ""}${formatCurrency(value)}`;
}

/** How far the sinking funds pass the savings; a column's warning says
 *  where to fix it. */
export function overWarning(over: number, column: boolean): string {
  return `⚠ ${formatCurrency(over)} over${column ? " → fix in Savings" : ""}`;
}

/** A weighted budget column's share of the year. */
export function monthsNote(months: number): string {
  return `${months} month${months === 1 ? "" : "s"}`;
}

export function lineName(label: BudgetSummaryLineLabel): string {
  if (label.kind === "tax") return BUDGET_SUMMARY_TAX_NAMES[label.part];
  if (label.kind === "unallocated") return BUDGET_SUMMARY_UNALLOCATED_NAME;
  return label.name;
}

function RowMark({ mark }: { mark: RowLook["mark"] }) {
  switch (mark) {
    case "green-dot":
      return <span className="h-2 w-2 rounded-full bg-green-600" />;
    case "green-status":
      return <StatusDot color="green" />;
    case "blue-status":
      return <StatusDot color="blue" className="flex-shrink-0" />;
    case "purple-dot":
      return (
        <span className="h-2 w-2 flex-shrink-0 rounded-full bg-purple-400" />
      );
    case "emerald-dot":
      return <span className="h-2 w-2 rounded-full bg-emerald-500" />;
    case null:
      return null;
  }
}

const ROW_TIPS: Partial<Record<BudgetSummaryRowId, string>> =
  BUDGET_SUMMARY_ROW_TIPS;

function rowTip(id: BudgetSummaryRowId, budgetNote: string): string | null {
  if (id === "takeHome") return takeHomeTip(budgetNote);
  return ROW_TIPS[id] ?? null;
}

/** A row's name: its toggle when it opens (else its mark), its name, the
 *  savings profile's name and its tip. `onToggle` is the toggle's own
 *  handler where no table row takes its click. */
export function SummaryRowName({
  row,
  open,
  budgetNote,
  savingsProfileName,
  onToggle,
}: {
  row: BudgetSummaryRow;
  open: boolean;
  budgetNote: string;
  savingsProfileName: string | undefined;
  onToggle?: () => void;
}) {
  const tip = rowTip(row.id, budgetNote);
  return (
    <span className="flex items-center gap-1.5">
      {row.lines.length > 0 ? (
        <RowToggle open={open} row={row.id} onToggle={onToggle} />
      ) : (
        <RowMark mark={SUMMARY_LOOK[row.id].mark} />
      )}
      {BUDGET_SUMMARY_ROW_NAMES[row.id]}
      {row.id === "savings" && savingsProfileName && (
        <span className="text-micro text-faint font-normal">
          ({savingsProfileName})
        </span>
      )}
      {tip && <HelpTip text={tip} />}
    </span>
  );
}
