/**
 * Smoke test for the Expenses page content (v0.10.4 commit 5a, before 8a
 * gives its group rows a keyboard path): with a budget API's categories
 * cached, the summary and the category table render, and a group row's
 * click expands its categories. The page writes nothing, so the row toggle
 * stands in for a mutation. No baseline household has a budget API, so the
 * data is invented here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";
import { ScenarioProvider } from "@/lib/context/scenario-context";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ExpensesContent } from "@/app/(dashboard)/expenses/expenses-content";
import { comparisonPeriods } from "@/lib/pure/budget/comparison-periods";
import { expensesComparisonReadingOf } from "@/lib/pure/budget/expenses-comparison";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

function mount() {
  return render(
    <TooltipProvider>
      <ScenarioProvider>
        <ExpensesContent />
      </ScenarioProvider>
    </TooltipProvider>,
  );
}

describe("ExpensesContent", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery("budget.listApiCategories", {
      groups: [
        {
          id: "g-food",
          name: "Food",
          categories: [
            {
              id: "c-groceries",
              name: "Groceries",
              budgeted: 600,
              activity: -540.25,
              balance: 59.75,
            },
            {
              id: "c-dining",
              name: "Dining Out",
              budgeted: 150,
              activity: -210,
              balance: -60,
            },
          ],
        },
        {
          id: "g-home",
          name: "Home",
          categories: [
            {
              id: "c-power",
              name: "Electric",
              budgeted: 120,
              activity: -98.4,
              balance: 21.6,
            },
          ],
        },
      ],
    });
    setQuery("budget.listApiActuals", {
      actuals: [],
      service: "ynab",
      month: "2026-03",
      linkedColumnIndex: 0,
    });
  });

  it("shows the summary and one row per category group", () => {
    mount();
    expect(screen.getByRole("heading", { name: "Expenses" })).toBeTruthy();
    expect(screen.getByText("Category Detail — This Month")).toBeTruthy();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Food")).toBeTruthy();
    expect(within(table).getByText("Home")).toBeTruthy();
    // Collapsed: no category rows yet.
    expect(within(table).queryByText("Groceries")).toBeNull();
    expect(within(table).getByText("$848.65")).toBeTruthy();
  });

  it("shows the paycheck's notes: a job it names is left out of the income", () => {
    const note = "The job at Quiet Co has no salary";
    setQuery("paycheck.computeSummary", {
      people: [],
      unknownTypeNotes: [note],
    });
    mount();
    expect(screen.getByText(note)).toBeTruthy();
  });

  describe("monthly net income", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      // $4,500 spent this month.
      setQuery("budget.listApiCategories", {
        groups: [
          {
            id: "g-food",
            name: "Food",
            categories: [
              {
                id: "c-groceries",
                name: "Groceries",
                budgeted: 5000,
                activity: -4500,
                balance: 500,
              },
            ],
          },
        ],
      });
    });
    afterEach(() => vi.useRealTimers());

    // Ana: $3,000 a check every two weeks from Jan 2, 2026, two checks a month in her budget.
    const ana = (rules: { from: string; to: null; splits: [] }[]) =>
      setQuery("paycheck.computeSummary", {
        people: [
          {
            person: { id: 1, name: "Ana" },
            budgetPerMonth: 2,
            paycheck: { netPay: 3000, periodsPerYear: 26 },
            job: {
              id: 1,
              startDate: "2020-01-01",
              endDate: null,
              payPeriod: "biweekly",
              anchorPayDate: "2026-01-02",
              extraPaycheckRouting: { rules },
            },
          },
        ],
      });
    const card = (label: string) =>
      screen.getByText(label).parentElement!.textContent;

    it.each([
      ["extras to savings, three checks", true, "2026-01-15", "$6,000", "25.0"],
      ["extras kept, two checks", false, "2026-02-15", "$6,000", "25.0"],
      ["extras kept, three checks", false, "2026-01-15", "$9,000", "50.0"],
    ])("%s", (_, toSavings, day, income, left) => {
      vi.setSystemTime(new Date(`${day}T12:00:00Z`));
      ana(toSavings ? [{ from: "2026-01", to: null, splits: [] }] : []);
      mount();
      expect(card("Monthly Net Income")).toContain(income);
      expect(card("Left Over After Spending")).toContain(`${left}%`);
    });

    it("doesn't say there is no paycheck before the paychecks load", () => {
      mount();
      expect(card("Monthly Net Income")).toContain("—");
      expect(screen.queryByText("no paycheck")).toBeNull();
    });

    it("is missing, never $0, when nobody has a paycheck", () => {
      setQuery("paycheck.computeSummary", {
        people: [{ person: { id: 1, name: "Ana" }, job: null, paycheck: null }],
      });
      mount();
      expect(card("Monthly Net Income")).toBe(
        "Monthly Net Income—from paycheck",
      );
      expect(card("Left Over After Spending")).toContain("—no paycheck");
    });
  });

  it("reads more spending this year as more, in the loss colour, with a plus", () => {
    const spent = (amount: number, date: string) => ({
      id: date,
      accountId: "a1",
      accountName: "Checking",
      date,
      amount,
      payeeName: null,
      categoryId: "c-dining",
      categoryName: "Dining Out",
      memo: null,
      cleared: true,
      approved: true,
      deleted: false,
    });
    setQuery(
      "projection.readings.getExpensesComparison",
      expensesComparisonReadingOf({
        service: "ynab",
        periods: comparisonPeriods("month", "2026-03-20"),
        groups: [
          {
            name: "Food",
            categories: [{ id: "c-dining", name: "Dining Out" }],
          },
        ],
        excludedNames: new Set(),
        cached: {
          transactions: [spent(-200, "2026-03-05"), spent(-150, "2025-03-05")],
          from: "2025-01-01",
          through: "2026-03-20",
        },
      }),
    );
    mount();
    expect(screen.getByText("03/2026 vs 2025")).toBeTruthy();
    const row = screen.getAllByText("Dining Out").at(-1)!.closest("tr")!;
    const more = within(row).getByText("$50.00 more");
    expect(more.className).toContain("text-red-700");
    const share = within(row).getByText("+33.3%");
    expect(share.className).toContain("text-red-700");
  });

  it("expands a group's categories on its row's click", () => {
    mount();
    const table = screen.getByRole("table");
    fireEvent.click(within(table).getByText("Food").closest("tr")!);
    expect(within(table).getByText("Groceries")).toBeTruthy();
    expect(within(table).getByText("Dining Out")).toBeTruthy();
    expect(within(table).queryByText("Electric")).toBeNull();
    fireEvent.click(within(table).getByText("Food").closest("tr")!);
    expect(within(table).queryByText("Groceries")).toBeNull();
  });
});
