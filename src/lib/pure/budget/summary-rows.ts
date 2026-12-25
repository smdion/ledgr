/**
 * The Budget summary's rows: the household's pay against each budget
 * column's spending, and what is left as savings.
 */
import { weightedYear } from "./weighted-year";
import type {
  BudgetSummaryFigures,
  BudgetSummaryLine,
  BudgetSummaryRow,
  BudgetSummaryTaxPart,
  ColumnResult,
  PayrollBreakdown,
  SinkingFundLine,
} from "./summary-rows.types";

/** Sum of all sinking-fund monthly commitments. */
export function computeTotalSinking(sinkingFunds: SinkingFundLine[]): number {
  return sinkingFunds.reduce((s, f) => s + f.monthlyContribution, 0);
}

/**
 * Take-home minus budgeted expenses minus sinking funds: the unassigned monthly
 * leftover. Shared by the Savings row and the summary bar headline.
 */
export function computeUnallocated(
  netMonthly: number,
  totalMonthly: number,
  totalSinking: number,
): number {
  return netMonthly - totalMonthly - totalSinking;
}

/** Sinking funds warn once they pass the savings by more than a cent. */
const OVER_CAPACITY_TOLERANCE = 0.01;

const TAX_PARTS: readonly BudgetSummaryTaxPart[] = [
  "federalWithholding",
  "ficaSS",
  "ficaMedicare",
];

function overCapacity(overage: number): number | null {
  return overage > OVER_CAPACITY_TOLERANCE ? overage : null;
}

/** The summary's rows: one pay, the same in every column, against each
 *  column's spending. A weighted budget adds each row's typical month (Σ value
 *  × months ÷ 12) and judges over-capacity only there. */
export function budgetSummaryRows(input: {
  payroll: PayrollBreakdown;
  columns: ColumnResult[];
  columnMonths: number[] | null;
  sinkingFunds: SinkingFundLine[] | undefined;
}): BudgetSummaryRow[] {
  const { payroll, columns, columnMonths } = input;
  const sinkingFunds = input.sinkingFunds ?? [];
  const months =
    columnMonths !== null && columnMonths.length > 0 ? columnMonths : null;
  const blendedOf = (values: number[]) =>
    months ? weightedYear(values, months) / 12 : null;
  const figures = (values: number[]): BudgetSummaryFigures => ({
    columns: values,
    blended: blendedOf(values),
  });
  const everyColumn = (value: number) => figures(columns.map(() => value));
  const row = (
    id: BudgetSummaryRow["id"],
    values: BudgetSummaryFigures,
    lines: BudgetSummaryLine[] = [],
  ): BudgetSummaryRow => ({ id, ...values, lines, over: null });
  const named = (
    prefix: string,
    lines: { name: string; monthly: number }[],
  ): BudgetSummaryLine[] =>
    lines.map((line, index): BudgetSummaryLine => ({
      key: `${prefix}-${index}`,
      label: { kind: "named", name: line.name },
      ...everyColumn(line.monthly),
    }));

  const rows: BudgetSummaryRow[] = [
    row(
      "gross",
      everyColumn(payroll.grossMonthly),
      payroll.grossLines.length > 1 ? named("gross", payroll.grossLines) : [],
    ),
    row(
      "taxes",
      everyColumn(payroll.totalTaxes),
      TAX_PARTS.map((part): BudgetSummaryLine => ({
        key: part,
        label: { kind: "tax", part },
        ...everyColumn(payroll[part]),
      })),
    ),
  ];
  if (payroll.preTaxLines.length > 0)
    rows.push(
      row(
        "preTax",
        everyColumn(payroll.totalPreTax),
        named("pre", payroll.preTaxLines),
      ),
    );
  if (payroll.postTaxLines.length > 0)
    rows.push(
      row(
        "postTax",
        everyColumn(payroll.totalPostTax),
        named("post", payroll.postTaxLines),
      ),
    );
  rows.push(
    row(
      "takeHome",
      everyColumn(payroll.netMonthly),
      payroll.takeHomeLines.length > 1
        ? named("takeHome", payroll.takeHomeLines)
        : [],
    ),
    row("essential", figures(columns.map((r) => r.essentialTotal))),
    row("discretionary", figures(columns.map((r) => r.discretionaryTotal))),
    savingsRow(payroll, columns, months, sinkingFunds, figures, blendedOf),
  );
  return rows;
}

/** Savings: take-home minus the column's spending. It opens to the sinking
 *  funds and the unallocated rest. */
function savingsRow(
  payroll: PayrollBreakdown,
  columns: ColumnResult[],
  months: number[] | null,
  sinkingFunds: SinkingFundLine[],
  figures: (values: number[]) => BudgetSummaryFigures,
  blendedOf: (values: number[]) => number | null,
): BudgetSummaryRow {
  const totalSinking = computeTotalSinking(sinkingFunds);
  const savings = figures(
    columns.map((r) => payroll.netMonthly - r.totalMonthly),
  );
  const over = {
    columns: savings.columns.map((value) =>
      months ? null : overCapacity(totalSinking - value),
    ),
    blended:
      savings.blended === null
        ? null
        : overCapacity(totalSinking - savings.blended),
  };
  if (sinkingFunds.length === 0)
    return { id: "savings", ...savings, lines: [], over };
  const blendedNet = blendedOf(columns.map(() => payroll.netMonthly));
  const blendedSpending = blendedOf(columns.map((r) => r.totalMonthly));
  const lines: BudgetSummaryLine[] = [
    ...sinkingFunds.map((fund): BudgetSummaryLine => ({
      key: `fund-${fund.id}`,
      label: { kind: "fund", name: fund.name },
      columns: columns.map(() => fund.monthlyContribution),
      blended: months ? fund.monthlyContribution : null,
    })),
    {
      key: "unallocated",
      label: { kind: "unallocated" },
      columns: columns.map((r) =>
        computeUnallocated(payroll.netMonthly, r.totalMonthly, totalSinking),
      ),
      blended:
        blendedNet === null || blendedSpending === null
          ? null
          : computeUnallocated(blendedNet, blendedSpending, totalSinking),
    },
  ];
  return { id: "savings", ...savings, lines, over };
}
