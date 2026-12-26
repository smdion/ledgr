/**
 * Smoke test for the Budget page's summary table: one column per budget
 * mode, the paycheck and spending rows, Savings with its sinking funds and
 * over-capacity warning, the Blended column of a weighted budget, a subtotal
 * that expands to its lines, and a mode's header that makes it active. The
 * table writes nothing itself: the header's click is the page's
 * budget-column setting.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BudgetSummary } from "@/components/budget/budget-summary";
import type { PayrollBreakdown } from "@/components/budget/types";
import { gainLossTextColor } from "@/lib/utils/colors";
import { pressKey } from "./keyboard";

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

function mount(
  onSetActiveColumn = vi.fn(),
  options: {
    columnMonths?: number[] | null;
    sinking?: number;
    leanSpending?: number;
    /** A viewer without Budget access: no column pick. */
    noPick?: boolean;
  } = {},
) {
  render(
    <TooltipProvider>
      <BudgetSummary
        cols={["Standard", "Lean"]}
        activeColumn={0}
        onSetActiveColumn={options.noPick ? undefined : onSetActiveColumn}
        allColumnResults={[
          {
            totalMonthly: 5200,
            essentialTotal: 3900,
            discretionaryTotal: 1300,
          },
          {
            totalMonthly: options.leanSpending ?? 4100,
            essentialTotal: 3600,
            discretionaryTotal: (options.leanSpending ?? 4100) - 3600,
          },
        ]}
        payrollBreakdowns={[payroll, payroll]}
        columnMonths={options.columnMonths ?? null}
        sinkingFunds={[
          {
            id: 1,
            name: "New roof",
            monthlyContribution: options.sinking ?? 150,
          },
        ]}
      />
    </TooltipProvider>,
  );
  return onSetActiveColumn;
}

/** The table row whose first cell starts with `name` (a help tip adds "?"):
 *  the name, then each figure cell's text. */
function rowCells(name: string): string[] {
  const table = screen.getByRole("table");
  const row = within(table)
    .getAllByRole("row")
    .find((tr) => tr.querySelector("td")?.textContent?.startsWith(name));
  if (!row) throw new Error(`no row ${name}`);
  const figures = Array.from(row.querySelectorAll("td")).slice(1);
  return [name, ...figures.map((td) => td.textContent)];
}

describe("BudgetSummary", () => {
  it("shows one column per mode and the paycheck rows", () => {
    mount();
    const table = screen.getByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["", "Standard●", "Lean"]);
    expect(within(table).getByText("Gross Income")).toBeTruthy();
    expect(within(table).getByText("Taxes")).toBeTruthy();
    expect(within(table).getAllByText("$9,000.00")).toHaveLength(2);
    expect(within(table).getAllByText("−$1,588.50")).toHaveLength(2);
  });

  it("expands the pre-tax deductions to their lines", () => {
    mount();
    const table = screen.getByRole("table");
    expect(within(table).queryByText("401k")).toBeNull();
    fireEvent.click(
      within(table).getByText("Pre-Tax Deductions").closest("tr")!,
    );
    expect(within(table).getByText("401k")).toBeTruthy();
    expect(within(table).getByText("HSA")).toBeTruthy();
  });

  it.each([["Enter" as const], [" " as const]])(
    "%j on a row's toggle expands it, as a click does",
    (key) => {
      mount();
      const table = screen.getByRole("table");
      const toggle = within(table).getByRole("button", {
        name: "Pre-Tax Deductions",
      });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      pressKey(toggle, key);
      expect(within(table).getByText("401k")).toBeTruthy();
      expect(toggle).toHaveAttribute("aria-expanded", "true");
    },
  );

  it("shows each column's savings and the subtotal rows", () => {
    mount();
    expect(rowCells("Essential")).toEqual([
      "Essential",
      "−$3,900.00",
      "−$3,600.00",
    ]);
    expect(rowCells("Discretionary")).toEqual([
      "Discretionary",
      "−$1,300.00",
      "−$500.00",
    ]);
    expect(rowCells("Take-Home Pay")).toEqual([
      "Take-Home Pay",
      "$6,361.50",
      "$6,361.50",
    ]);
    expect(rowCells("Savings")).toEqual(["Savings", "$1,161.50", "$2,261.50"]);
  });

  it("opens Savings to its sinking funds and the unallocated rest", () => {
    mount();
    const table = screen.getByRole("table");
    expect(within(table).queryByText("New roof")).toBeNull();
    fireEvent.click(within(table).getByRole("button", { name: "Savings" }));
    expect(rowCells("New roof")).toEqual(["New roof", "$150.00", "$150.00"]);
    expect(rowCells("Unallocated")).toEqual([
      "Unallocated",
      "$1,011.50",
      "$2,111.50",
    ]);
  });

  it("warns on a column whose sinking funds pass its savings", () => {
    mount(vi.fn(), { sinking: 1500 });
    expect(rowCells("Savings")).toEqual([
      "Savings",
      "$1,161.50⚠ $338.50 over → fix in Savings",
      "$2,261.50",
    ]);
  });

  it("adds the Blended column for a weighted budget, warning only there", () => {
    mount(vi.fn(), { columnMonths: [9, 3], sinking: 1500 });
    const table = screen.getByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["", "Standard", "Lean", "Blended"]);
    expect(rowCells("Gross Income")).toEqual([
      "Gross Income",
      "$9,000.00",
      "$9,000.00",
      "$9,000.00",
    ]);
    expect(rowCells("Essential")).toEqual([
      "Essential",
      "−$3,900.00",
      "−$3,600.00",
      "−$3,825.00",
    ]);
    expect(rowCells("Savings")).toEqual([
      "Savings",
      "$1,161.50",
      "$2,261.50",
      "$1,436.50⚠ $63.50 over",
    ]);
    fireEvent.click(within(table).getByRole("button", { name: "Savings" }));
    expect(rowCells("New roof")).toEqual([
      "New roof",
      "$1,500.00",
      "$1,500.00",
      "$1,500.00",
    ]);
    expect(rowCells("Unallocated")).toEqual([
      "Unallocated",
      "-$338.50",
      "$761.50",
      "-$63.50",
    ]);
  });

  it("stacks one card per column on phones, the active one marked", () => {
    const onSetActiveColumn = mount();
    const cards = screen.getAllByRole("heading", { level: 3 });
    expect(cards.map((h) => h.textContent)).toEqual(["Standard", "Lean"]);
    const standard = cards[0]!.closest<HTMLElement>("div.rounded-lg")!;
    expect(within(standard).getByText("Active")).toBeTruthy();
    expect(within(standard).getByText("$1,161.50")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Set active Lean" }));
    expect(onSetActiveColumn).toHaveBeenCalledWith(1);
  });

  it("colours savings by its sign in the table and on the cards", () => {
    mount(vi.fn(), { leanSpending: 7000 });
    const loss = `.${gainLossTextColor(-1)}`;
    const lean = screen
      .getAllByRole("heading", { level: 3 })[1]!
      .closest<HTMLElement>("div.rounded-lg")!;
    expect(
      within(lean)
        .getByText(/^.\$638\.50$/)
        .closest(loss),
    ).not.toBeNull();
    const savings = within(screen.getByRole("table"))
      .getAllByRole("row")
      .find((tr) =>
        tr.querySelector("td")?.textContent?.startsWith("Savings"),
      )!;
    expect(savings.querySelectorAll("td")[2]!.matches(loss)).toBe(true);
    for (const figure of screen.getAllByText("$1,161.50"))
      expect(figure.closest(`.${gainLossTextColor(1)}`)).not.toBeNull();
  });

  it("opens a row in every card from one card's toggle", () => {
    mount();
    const lean = screen
      .getAllByRole("heading", { level: 3 })[1]!
      .closest<HTMLElement>("div.rounded-lg")!;
    fireEvent.click(
      within(lean).getByRole("button", { name: "Pre-Tax Deductions" }),
    );
    expect(screen.getAllByText("401k")).toHaveLength(3);
  });

  it("puts a weighted budget's Blended card first, naming each card's months", () => {
    mount(vi.fn(), { columnMonths: [9, 3] });
    const cards = screen.getAllByRole("heading", { level: 3 });
    expect(cards.map((h) => h.textContent)).toEqual([
      "Blended",
      "Standard",
      "Lean",
    ]);
    expect(screen.getByText("3 months")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Set active/ })).toBeNull();
  });

  it("offers no column pick without Budget access, and still marks the active one", () => {
    mount(vi.fn(), { noPick: true });
    expect(screen.queryByTitle("Set Lean as the active column")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Set active/ })).toBeNull();
    expect(
      screen.getByTitle("Standard is the active budget column"),
    ).toBeTruthy();
  });

  it("makes a mode active from its header", () => {
    const onSetActiveColumn = mount();
    fireEvent.click(screen.getByTitle("Set Lean as the active column"));
    expect(onSetActiveColumn).toHaveBeenCalledWith(1);
  });

  it.each([["Enter" as const], [" " as const]])(
    "%j on a mode's header switch makes it active, as a click does",
    (key) => {
      const onSetActiveColumn = mount();
      const standard = screen.getByRole("button", { name: /^Standard/ });
      const lean = screen.getByRole("button", { name: "Lean" });
      expect(standard).toHaveAttribute("aria-pressed", "true");
      expect(lean).toHaveAttribute("aria-pressed", "false");
      pressKey(lean, key);
      expect(onSetActiveColumn).toHaveBeenCalledTimes(1);
      expect(onSetActiveColumn).toHaveBeenCalledWith(1);
    },
  );
});
