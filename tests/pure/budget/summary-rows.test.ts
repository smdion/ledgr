import { describe, it, expect } from "vitest";
import {
  budgetSummaryRows,
  computeTotalSinking,
  computeUnallocated,
} from "@/lib/pure/budget/summary-rows";
import type {
  BudgetSummaryRow,
  PayrollBreakdown,
} from "@/lib/pure/budget/summary-rows.types";

const payroll: PayrollBreakdown = {
  grossMonthly: 9000,
  federalWithholding: 900,
  ficaSS: 558,
  ficaMedicare: 130.5,
  totalTaxes: 1588.5,
  preTaxLines: [
    { name: "401k", monthly: 750 },
    { name: "HSA", monthly: 300 },
  ],
  totalPreTax: 1050,
  postTaxLines: [],
  totalPostTax: 0,
  netMonthly: 6361.5,
  takeHomeLines: [{ name: "Avery", monthly: 6361.5 }],
  grossLines: [{ name: "Avery", monthly: 9000 }],
  budgetNote: "",
};

const columns = [
  { totalMonthly: 5200, essentialTotal: 3900, discretionaryTotal: 1300 },
  { totalMonthly: 4100, essentialTotal: 3600, discretionaryTotal: 500 },
];

function rowOf(rows: BudgetSummaryRow[], id: BudgetSummaryRow["id"]) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no ${id} row`);
  return row;
}

describe("budgetSummaryRows", () => {
  it("lists the pay and spending rows, leaving out empty deductions", () => {
    const rows = budgetSummaryRows({
      payroll,
      columns,
      columnMonths: null,
      sinkingFunds: [],
    });
    expect(rows.map((r) => r.id)).toEqual([
      "gross",
      "taxes",
      "preTax",
      "takeHome",
      "essential",
      "discretionary",
      "savings",
    ]);
    expect(rowOf(rows, "gross")).toMatchObject({
      columns: [9000, 9000],
      blended: null,
      lines: [],
    });
    expect(rowOf(rows, "taxes").lines.map((l) => l.label)).toEqual([
      { kind: "tax", part: "federalWithholding" },
      { kind: "tax", part: "ficaSS" },
      { kind: "tax", part: "ficaMedicare" },
    ]);
    expect(rowOf(rows, "essential").columns).toEqual([3900, 3600]);
  });

  it("opens gross and take-home pay only for two or more people", () => {
    const two: PayrollBreakdown = {
      ...payroll,
      grossLines: [
        { name: "Avery", monthly: 5000 },
        { name: "Blake", monthly: 4000 },
      ],
      takeHomeLines: [
        { name: "Avery", monthly: 3500 },
        { name: "Blake", monthly: 2861.5 },
      ],
    };
    const rows = budgetSummaryRows({
      payroll: two,
      columns,
      columnMonths: null,
      sinkingFunds: [],
    });
    expect(rowOf(rows, "gross").lines.map((l) => l.columns)).toEqual([
      [5000, 5000],
      [4000, 4000],
    ]);
    expect(rowOf(rows, "takeHome").lines).toHaveLength(2);
  });

  it("works out savings per column, with the sinking funds and the rest", () => {
    const rows = budgetSummaryRows({
      payroll,
      columns,
      columnMonths: null,
      sinkingFunds: [{ id: 1, name: "New roof", monthlyContribution: 1500 }],
    });
    const savings = rowOf(rows, "savings");
    expect(savings.columns).toEqual([1161.5, 2261.5]);
    expect(savings.over).toEqual({ columns: [338.5, null], blended: null });
    expect(savings.lines).toEqual([
      {
        key: "fund-1",
        label: { kind: "fund", name: "New roof" },
        columns: [1500, 1500],
        blended: null,
      },
      {
        key: "unallocated",
        label: { kind: "unallocated" },
        columns: [-338.5, 761.5],
        blended: null,
      },
    ]);
  });

  it("adds a weighted budget's typical month and warns only there", () => {
    const rows = budgetSummaryRows({
      payroll,
      columns,
      columnMonths: [9, 3],
      sinkingFunds: [{ id: 1, name: "New roof", monthlyContribution: 1500 }],
    });
    expect(rowOf(rows, "essential").blended).toBe(3825);
    const savings = rowOf(rows, "savings");
    expect(savings.blended).toBe(1436.5);
    expect(savings.over).toEqual({ columns: [null, null], blended: 63.5 });
    expect(savings.lines.map((l) => l.blended)).toEqual([1500, -63.5]);
  });

  it("opens Savings to nothing without sinking funds", () => {
    const rows = budgetSummaryRows({
      payroll,
      columns,
      columnMonths: [],
      sinkingFunds: undefined,
    });
    const savings = rowOf(rows, "savings");
    expect(savings.lines).toEqual([]);
    expect(savings.blended).toBeNull();
    expect(savings.over).toEqual({ columns: [null, null], blended: null });
  });
});

describe("computeTotalSinking and computeUnallocated", () => {
  it("sum the funds and take them and spending from take-home", () => {
    const funds = [
      { id: 1, name: "Roof", monthlyContribution: 100 },
      { id: 2, name: "Car", monthlyContribution: 50.5 },
    ];
    expect(computeTotalSinking(funds)).toBe(150.5);
    expect(computeTotalSinking([])).toBe(0);
    expect(computeUnallocated(6000, 4000, 150.5)).toBe(1849.5);
  });
});
