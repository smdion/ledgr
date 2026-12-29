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
import { YEAR_COMPARE_AHEAD_TITLE } from "@/lib/config/display-labels/year-compare-ahead";
import { limitRows as nextYearLimitRows } from "@/lib/pure/net-worth/year-compare-ahead";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import { investmentRows } from "@/lib/pure/investments/year-compare-investments";
import {
  contributionRows,
  limitRows,
} from "@/lib/pure/contributions/year-compare-contributions";
import { personPayRows } from "@/lib/pure/household/year-compare-pay";
import {
  compareMoney,
  compareRate,
  yearsToCompare,
  type CompareYear,
} from "@/lib/pure/net-worth/year-compare";
import { noYearSpending } from "@/lib/pure/budget/year-spend";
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

/** An account's first year, whose capital gives no return, and the year after. */
const OPENED = {
  beginningBalance: 0,
  totalContributions: 0,
  yearlyGainLoss: 0,
  endingBalance: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  annualReturnPct: null,
};
const GREW = {
  ...OPENED,
  totalContributions: 2_000,
  yearlyGainLoss: 100,
  endingBalance: 2_100,
  annualReturnPct: 0.1,
};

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
            about: ["A line under the table."],
          },
          investments: {
            title: "Investments",
            rows: investmentRows({ earlier: null, later: null }),
            groups: [
              {
                id: "1-2",
                title: "Example 401k",
                rows: investmentRows({ earlier: OPENED, later: GREW }),
              },
            ],
            notes: [],
            about: [],
          },
          contributions: {
            title: "Contributions",
            rows: contributionRows({
              earlier: null,
              later: {
                totalContributions: 9_000,
                employerContributions: 2_000,
              },
            }),
            groups: [
              {
                id: "limit-1",
                title: "Alex: IRA limit",
                rows: limitRows(
                  {
                    earlier: { limit: 7_000, room: 1_000, issue: null },
                    later: { limit: 7_500, room: null, issue: null },
                  },
                  { earlier: false, later: true },
                  { earlier: false, later: false },
                ),
              },
            ],
            notes: [],
            about: [],
          },
          pay: {
            title: "Pay",
            rows: [
              compareMoney("takeHome", "Take-home pay (estimate)", {
                earlier: null,
                later: 90_000,
              }),
            ],
            groups: [
              {
                id: "person-1",
                title: "Alex",
                rows: personPayRows({
                  earlier: { salary: 100_000, bonus: 0 },
                  later: { salary: 110_000, bonus: 5_000 },
                }),
              },
            ],
            notes: [],
            about: ["Noted when 2025 was closed: $1,234.00 isn't counted."],
            see: { says: "It is elsewhere.", page: "Dashboard", href: "/" },
          },
          taxes: {
            title: "Taxes",
            rows: [compareMoney("agi", "AGI", { earlier: null, later: 1_000 })],
            notes: [],
            about: [],
          },
          savingsRate: {
            title: "Savings Rate",
            rows: [
              compareRate("savingsRate", "Savings rate", {
                earlier: 0.1,
                later: 0.125,
              }),
            ],
            notes: [],
            about: [],
          },
          outlook: {
            title: "Retirement Outlook",
            rows: [
              compareMoney("fiTarget", "FI target", {
                earlier: null,
                later: 900_000,
              }),
            ],
            notes: [],
            about: ["Milestones first reached in 2025: Your first $100k."],
          },
        },
        ahead: pair && {
          title: YEAR_COMPARE_AHEAD_TITLE,
          columns: { earlier: "2026", later: "2027" },
          rows: nextYearLimitRows({ ira_limit: 7_500 }, { ira_limit: 7_650 }),
          notes: [],
          about: [],
        },
        today: "2026-06-15",
      };
    },
  );
}

const SPENDING = "projection.readings.getYearCompareSpending";

/** The first table under the card heading `title`. */
const tableOf = (title: string) => {
  const heading = screen.getByRole("heading", { level: 2, name: title });
  return screen
    .getAllByRole("table")
    .find(
      (table) =>
        heading.compareDocumentPosition(table) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    )!;
};
const cells = (table = tableOf("Net Worth")) =>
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
    expect(screen.getByText("A line under the table.")).toBeTruthy();
  });

  it("shows each account under the household, its return's change in points", () => {
    serve(YEARS);
    render(<CompareContent />);
    const rows = cells(tableOf("Investments"));
    const dash = "\u2014";
    expect(rows.find(([name]) => name === "End of year")).toEqual([
      "End of year",
      "Not recorded",
      "Not recorded",
      dash,
      dash,
    ]);
    expect(rows.slice(rows.findIndex(([n]) => n === "Example 401k"))).toEqual([
      ["Example 401k"],
      ["Start of year", "$0.00", "$0.00", "+$0.00", dash],
      ["Money in", "$0.00", "$2,000.00", "+$2,000.00", dash],
      ["Growth", "$0.00", "$100.00", "+$100.00", dash],
      ["End of year", "$0.00", "$2,100.00", "+$2,100.00", dash],
      ["Return", dash, "10.0%", dash, dash],
    ]);
  });

  it("keeps an account's heading in view while its figures are swiped", () => {
    serve(YEARS);
    render(<CompareContent />);
    const heading = screen.getByText("Example 401k");
    expect([...heading.classList]).toEqual(
      expect.arrayContaining(["max-md:sticky", "max-md:left-0"]),
    );
  });

  it("shows each year's savings rate, its change in points", () => {
    serve(YEARS);
    render(<CompareContent />);
    expect(cells(tableOf("Savings Rate"))[1]).toEqual([
      "Savings rate",
      "10.0%",
      "12.5%",
      "+2.5 pts",
      "\u2014",
    ]);
  });

  it("shows whose money went in, then each person's limit and room", () => {
    serve(YEARS);
    render(<CompareContent />);
    const dash = "\u2014";
    expect(cells(tableOf("Contributions")).slice(1)).toEqual([
      ["You added", "Not recorded", "$7,000.00", dash, dash],
      ["Employer added", "Not recorded", "$2,000.00", dash, dash],
      ["Alex: IRA limit"],
      ["IRS limit", "$7,000.00", "$7,500.00", "+$500.00", "+7.1%"],
      ["Room left", "$1,000.00", dash, dash, dash],
    ]);
  });

  it("shows the household's take-home, then each person's pay", () => {
    serve(YEARS);
    render(<CompareContent />);
    const dash = "\u2014";
    expect(cells(tableOf("Pay")).slice(1)).toEqual([
      ["Take-home pay (estimate)", "Not recorded", "$90,000.00", dash, dash],
      ["Alex"],
      ["Salary", "$100,000.00", "$110,000.00", "+$10,000.00", "+10.0%"],
      ["Bonus", "$0.00", "$5,000.00", "+$5,000.00", dash],
    ]);
    const link = screen.getByRole("link", { name: "Open the Dashboard" });
    expect(link.getAttribute("href")).toBe("/");
    expect(link.parentElement?.textContent).toContain("It is elsewhere.");
  });

  it("looks ahead from this year to the next, whichever years are compared", () => {
    serve(YEARS);
    render(<CompareContent />);
    const card = screen.getAllByRole("table").at(-1);
    expect(cells(card)).toEqual([
      ["Figure", "2026", "2027", "Change", "Change %"],
      ["IRA: Annual limit", "$7,500.00", "$7,650.00", "+$150.00", "+2.0%"],
    ]);
  });

  it("masks every amount in privacy mode", () => {
    serve(YEARS);
    setPrivacyMode(true);
    render(<CompareContent />);
    setPrivacyMode(false);
    expect(document.body.textContent).toContain("Milestones first reached");
    expect(document.body.textContent).not.toMatch(/\$\d/);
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
    expect(
      screen.getByRole("link", { name: /Add a portfolio snapshot/ }),
    ).toHaveAttribute("href", "/portfolio");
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
    for (const table of screen.getAllByRole("table"))
      expect(controls?.contains(table)).toBe(false);
  });
});

describe("Compare Years' spending", () => {
  const spendingTable = () => tableOf("Spending and Budget");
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
    expect(queryCalls(SPENDING)).toContainEqual({ yearA: 2024, yearB: 2025 });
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
    // Every other card's table stays.
    expect(screen.getAllByRole("table")).toHaveLength(8);
  });

  it("masks its amounts in privacy mode", () => {
    setPrivacyMode(true);
    serve(YEARS);
    serveSpending();
    render(<CompareContent />);
    expect(document.body.textContent).toContain("Budgeted and Spent, 2025");
    expect(document.body.textContent).not.toMatch(/\$[\d,]+\.\d/);
  });
});
