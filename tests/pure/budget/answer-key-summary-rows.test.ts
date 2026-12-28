/**
 * Answer key, HH-28: the Budget summary's savings, its unallocated rest and
 * a weighted budget's typical month. Worked by hand, never read from
 * `src/`. Invented household only.
 *
 * The rules, and where they come from:
 * - A column's savings are the month's take-home less its budget, and its
 *   unallocated rest is those savings less the sinking funds' monthly
 *   amounts (CALCULATIONS HH-28; DESIGN § The financial philosophy and its stated deviations, YNAB: give every dollar a
 *   job, and break large costs into monthly savings).
 * - A weighted budget's year is each column's monthly total × the months
 *   it covers, summed (FIGURES § Budget, Budget for the year), so its
 *   typical month is that year ÷ 12.
 */
import { describe, expect, it } from "vitest";
import { budgetSummaryRows } from "@/lib/pure/budget/summary-rows";
import type {
  ColumnResult,
  PayrollBreakdown,
} from "@/lib/pure/budget/summary-rows.types";
import { cents } from "../../fixtures/answer-key";

const payroll: PayrollBreakdown = {
  grossMonthly: 8_000,
  federalWithholding: 1_000,
  ficaSS: 496,
  ficaMedicare: 116,
  totalTaxes: 1_612,
  preTaxLines: [{ name: "401(k)", monthly: 388 }],
  totalPreTax: 388,
  postTaxLines: [],
  totalPostTax: 0,
  netMonthly: 6_000,
  takeHomeLines: [],
  grossLines: [],
  budgetNote: "",
};

const columns: ColumnResult[] = [
  { totalMonthly: 4_000, essentialTotal: 3_000, discretionaryTotal: 1_000 },
  { totalMonthly: 5_500, essentialTotal: 3_500, discretionaryTotal: 2_000 },
];

const sinkingFunds = [
  { id: 1, name: "Car", monthlyContribution: 800 },
  { id: 2, name: "Gifts", monthlyContribution: 400 },
];

function savings(columnMonths: number[] | null) {
  const rows = budgetSummaryRows({
    payroll,
    columns,
    columnMonths,
    sinkingFunds,
  });
  const row = rows.find((r) => r.id === "savings")!;
  const rest = row.lines.find((l) => l.label.kind === "unallocated")!;
  return { row, rest };
}

describe("answer key: the Budget summary's savings (HH-28)", () => {
  // Take-home 6,000. Column 1 budgets 4,000: savings 2,000, less the funds'
  // 800 + 400 = 1,200 leaves 800. Column 2 budgets 5,500: savings 500,
  // and 500 − 1,200 = −700 unallocated. No weights: no typical month.
  it("budget/HH28-columns [HH-28] each column's savings and unallocated rest", () => {
    const { row, rest } = savings(null);
    cents(
      {
        savings1: row.columns[0]!,
        savings2: row.columns[1]!,
        rest1: rest.columns[0]!,
        rest2: rest.columns[1]!,
      },
      { savings1: 2_000, savings2: 500, rest1: 800, rest2: -700 },
    );
    expect(row.blended).toBeNull();
  });

  // Column 1 for 3 months, column 2 for 9: the year budgets 4,000 × 3 +
  // 5,500 × 9 = 61,500, a typical month of 5,125. Its savings are 6,000 −
  // 5,125 = 875, and 875 − 1,200 = −325 unallocated.
  it("budget/HH28-weighted [HH-28] a weighted budget's typical month weighs each column by its months", () => {
    const { row, rest } = savings([3, 9]);
    cents(
      { savings: row.blended ?? NaN, rest: rest.blended ?? NaN },
      { savings: 875, rest: -325 },
    );
  });
});
