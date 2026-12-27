/** Compare Years: the pickers, the "so far" and missing states, and the print button. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { CompareContent } from "@/app/(dashboard)/historical/compare/compare-content";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import {
  compareMoney,
  yearsToCompare,
  type CompareYear,
} from "@/lib/pure/net-worth/year-compare";
import { noYearSpending } from "@/lib/pure/budget/year-spend";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import {
  queryCalls,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const WORTH: Record<number, number> = {
  2024: 100_000,
  2025: 150_000,
  2026: 180_000,
};
const YEARS: CompareYear[] = [
  { year: 2026, state: "soFar" },
  { year: 2025, state: "closed" },
  { year: 2024, state: "closed" },
];

/** The reading over `recorded`, answered for whatever years the page asks. */
function serve(recorded: CompareYear[]) {
  setQuery(
    "projection.readings.getYearCompare",
    (picked?: { yearA: number; yearB: number }) => {
      const pair = yearsToCompare(recorded, picked);
      const worth = ({ year, state }: CompareYear) =>
        state === "noRecord" ? null : WORTH[year]!;
      return {
        recorded,
        pair,
        sections: pair && {
          netWorth: {
            title: "Net Worth",
            rows: [
              compareMoney("netWorth", "Net worth", {
                earlier: worth(pair.earlier),
                later: worth(pair.later),
              }),
            ],
            notes: [],
          },
        },
        today: "2026-06-15",
      };
    },
  );
}

const SPENDING = "projection.readings.getYearCompareSpending";

const cells = (table = screen.getByRole("table")) =>
  within(table)
    .getAllByRole("row")
    .map((row) =>
      [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
    );

beforeEach(resetTrpcMock);
afterEach(() => {
  setPrivacyMode(false);
  cleanup();
  vi.unstubAllGlobals();
});

describe("Compare Years", () => {
  it("opens on the two latest closed years", () => {
    serve(YEARS);
    render(<CompareContent />);
    expect(cells()).toEqual([
      ["Figure", "2024", "2025", "Change", "Change %"],
      ["Net worth", "$100,000.00", "$150,000.00", "+$50,000.00", "+50.0%"],
    ]);
  });

  it("compares the year in progress, labelled so far", () => {
    serve(YEARS);
    render(<CompareContent />);
    fireEvent.change(screen.getByLabelText("Year"), {
      target: { value: "2026" },
    });
    expect(cells()).toEqual([
      ["Figure", "2024", "2026 so far", "Change", "Change %"],
      ["Net worth", "$100,000.00", "$180,000.00", "+$80,000.00", "+80.0%"],
    ]);
  });

  it("swaps the years when one picker takes the other's year", () => {
    serve(YEARS);
    render(<CompareContent />);
    fireEvent.change(screen.getByLabelText("Year"), {
      target: { value: "2024" },
    });
    expect(screen.getByLabelText<HTMLSelectElement>("Year").value).toBe("2024");
    expect(
      screen.getByLabelText<HTMLSelectElement>("Compared with").value,
    ).toBe("2025");
    // The columns stay in time order.
    expect(cells()[0]).toEqual([
      "Figure",
      "2024",
      "2025",
      "Change",
      "Change %",
    ]);
  });

  it("shows one recorded year against a missing one, never $0", () => {
    serve(YEARS.slice(0, 1));
    render(<CompareContent />);
    expect(screen.getByText(YEAR_COMPARE_WORDS.oneYear)).toBeTruthy();
    expect(screen.queryByLabelText("Year")).toBeNull();
    expect(cells()).toEqual([
      ["Figure", "2025 (no record)", "2026 so far", "Change", "Change %"],
      ["Net worth", "Not recorded", "$180,000.00", "\u2014", "\u2014"],
    ]);
  });

  it("says so when no year is recorded, with nothing to pick or print", () => {
    serve([]);
    render(<CompareContent />);
    expect(screen.getByText(YEAR_COMPARE_WORDS.noYears)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("prints the page it shows, without the pickers and buttons", () => {
    serve(YEARS);
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<CompareContent />);
    const button = screen.getByRole("button", { name: "Print" });
    fireEvent.click(button);
    expect(print).toHaveBeenCalledOnce();
    const controls = button.closest(".print\\:hidden");
    expect(controls?.contains(screen.getByLabelText("Year"))).toBe(true);
    expect(controls?.contains(screen.getByRole("table"))).toBe(false);
  });
});

describe("Compare Years' spending", () => {
  const spendingTable = () => screen.getAllByRole("table")[1];
  const printButton = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: "Print" });
  const serveSpending = () =>
    setQuery(SPENDING, {
      status: "compared",
      service: "ynab",
      sentence: "Spending in YNAB.",
      notes: ["What counts."],
      spending: {
        columns: { earlier: "2024 (no data)", later: "2025" },
        total: compareMoney("total", "Total", { earlier: null, later: 0 }),
        categories: [
          compareMoney("c1", "Dining", { earlier: null, later: 1234.5 }),
        ],
        movers: [],
        months: [compareMoney("Jan", "Jan", { earlier: null, later: 70 })],
        merchants: [
          compareMoney("cafe", "Corner Cafe", { earlier: null, later: 60 }),
        ],
      },
      budget: {
        years: {
          earlier: null,
          later: {
            rows: [
              compareMoney("c1", "Dining", { earlier: 1000, later: 1234.5 }),
            ],
            total: compareMoney("total", "Total", {
              earlier: 1000,
              later: 1234.5,
            }),
          },
        },
        notes: ["No budgeted amounts for 2024."],
      },
    });

  it("shows what was budgeted beside what was spent, for a year that has it", () => {
    serve(YEARS);
    serveSpending();
    render(<CompareContent />);
    const year = screen.getByRole("region", {
      name: "Budgeted and Spent, 2025",
    });
    expect(cells(within(year).getByRole("table"))).toEqual([
      ["Category", "Budgeted", "Spent", "Difference", "Difference %"],
      ["Dining", "$1,000.00", "$1,234.50", "+$234.50", "+23.4%"],
      ["Total", "$1,000.00", "$1,234.50", "+$234.50", "+23.4%"],
    ]);
    expect(screen.queryByText(/Budgeted and Spent, 2024/)).toBeNull();
    expect(screen.getByText("No budgeted amounts for 2024.")).toBeTruthy();
  });

  it("shows each month and the top merchants, and no table with no rows", () => {
    serve(YEARS);
    serveSpending();
    render(<CompareContent />);
    const table = (name: string) =>
      cells(
        within(screen.getByRole("region", { name })).getByRole("table"),
      ).map((row) => row.slice(0, 3));
    expect(table("Month by Month")).toEqual([
      ["Month", "2024 (no data)", "2025"],
      ["Jan", "Not recorded", "$70.00"],
    ]);
    expect(table("Top Merchants")).toEqual([
      ["Merchant", "2024 (no data)", "2025"],
      ["Corner Cafe", "Not recorded", "$60.00"],
    ]);
    expect(screen.queryByText("Biggest Movers")).toBeNull();
  });

  it("shows each category and the total, a missing year never as $0", () => {
    serve(YEARS);
    serveSpending();
    render(<CompareContent />);
    expect(queryCalls(SPENDING)).toContainEqual({
      yearA: 2024,
      yearB: 2025,
      withBudget: true,
    });
    expect(cells(spendingTable())).toEqual([
      ["Category", "2024 (no data)", "2025", "Change", "Change %"],
      ["Dining", "Not recorded", "$1,234.50", "\u2014", "\u2014"],
      ["Total", "Not recorded", "$0.00", "\u2014", "\u2014"],
    ]);
    expect(screen.getByText("What counts.")).toBeTruthy();
  });

  it("shows Net Worth while the budget app is still answering, and waits to print", () => {
    serve(YEARS);
    setQueryState(SPENDING, { isLoading: true });
    render(<CompareContent />);
    expect(cells()[1]?.[0]).toBe("Net worth");
    expect(printButton().disabled).toBe(true);
  });

  it("keeps Net Worth and printing when the spending fails", () => {
    serve(YEARS);
    setQueryState(SPENDING, { isError: true, error: new Error("down") });
    render(<CompareContent />);
    expect(cells()[1]?.[0]).toBe("Net worth");
    expect(
      screen.getByText(/Couldn't load the two years' spending/),
    ).toBeTruthy();
    expect(printButton().disabled).toBe(false);
  });

  it("says so with no budget app connected", () => {
    serve(YEARS);
    setQuery(SPENDING, noYearSpending(null));
    render(<CompareContent />);
    expect(screen.getByText(/No budget app .* is connected/)).toBeTruthy();
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });

  it("masks its amounts in privacy mode", () => {
    setPrivacyMode(true);
    serve(YEARS);
    serveSpending();
    render(<CompareContent />);
    expect(spendingTable()?.textContent).not.toMatch(/\d,\d{3}|\$0/);
  });
});
