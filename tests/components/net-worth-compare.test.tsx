/** The Net Worth Comparison card: each compared amount's figures and sign, the
 *  year-end a past date reads, and a missing balance. Invented figures. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { NetWorthCompare } from "@/components/net-worth/net-worth-compare";
import { queryCalls, setQuery } from "./trpc-mock";

const to = {
  date: "2026-03-07",
  snapshotDate: "2026-03-07",
  netWorth: 120_000,
  balancesFrom: { from: "today" as const },
};

function open() {
  render(<NetWorthCompare availableYears={[2024, 2025]} />);
  fireEvent.click(screen.getByText(/Net Worth Comparison/));
}

describe("NetWorthCompare", () => {
  it("signs a gain, leaves no change unsigned, and names each date's sources", () => {
    setQuery("netWorth.computeComparison", {
      from: {
        date: "2025-06-01",
        snapshotDate: "2025-05-30",
        netWorth: 100_000,
        balancesFrom: { from: "yearEnd", year: 2024 },
      },
      to,
      absoluteChange: 20_000,
      percentChange: 0.2,
      categories: [
        { label: "Cash", from: 5_000, to: 5_000, delta: 0 },
        { label: "Mortgage", from: -9_000, to: -9_500, delta: -500 },
      ],
      portfolioBreakdown: [
        { label: "preTax", from: 95_000, to: 115_500, delta: 20_500 },
      ],
    });
    open();
    expect(screen.getByText("Snapshot: May 30, 2025")).toBeTruthy();
    expect(screen.queryByText("Snapshot: Mar 7, 2026")).toBeNull();
    expect(screen.getByText("Other balances: end of 2024")).toBeTruthy();
    expect(screen.getByText("Other balances: today")).toBeTruthy();
    // The change under the dates, and the Net Worth row's.
    expect(screen.getAllByText("+$20,000.00")).toHaveLength(2);
    expect(screen.getByText("$0.00")).toBeTruthy();
    expect(screen.getByText("-$500.00")).toBeTruthy();
    expect(screen.getByText("+$20,500.00")).toBeTruthy();
    expect(screen.getByText("Traditional")).toBeTruthy();
    expect(screen.queryByText("preTax")).toBeNull();
  });

  it("names the budget app's day, what stays at the year-end, and days that differ", () => {
    const from = {
      date: "2025-06-30",
      snapshotDate: "2025-06-28",
      netWorth: 100_000,
      balancesFrom: {
        from: "budgetApp" as const,
        day: "2025-06-28",
        year: 2024,
        yearEndParts: ["homeValue" as const, "otherAssets" as const],
      },
      daysDiffer: true,
    };
    const result = {
      from,
      to,
      absoluteChange: 20_000,
      percentChange: 0.2,
      categories: [],
      portfolioBreakdown: [],
    };
    setQuery("netWorth.computeComparison", result);
    const { unmount } = render(
      <NetWorthCompare availableYears={[2024, 2025]} />,
    );
    fireEvent.click(screen.getByText(/Net Worth Comparison/));
    expect(
      screen.getByText(
        "Other balances: Jun 28, 2025. Home value and Other assets: end of 2024",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/are from different days/)).toBeTruthy();
    unmount();

    setQuery("netWorth.computeComparison", {
      ...result,
      from: {
        ...from,
        balancesFrom: { ...from.balancesFrom, yearEndParts: [] },
        daysDiffer: false,
      },
    });
    open();
    expect(screen.getByText("Other balances: Jun 28, 2025")).toBeTruthy();
    expect(screen.queryByText(/are from different days/)).toBeNull();
  });

  it("asks for today with no end date", () => {
    open();
    expect(queryCalls("netWorth.computeComparison").at(-1)).toMatchObject({
      dateTo: undefined,
    });
  });

  it("shows a date before the first year-end as not recorded, never $0", () => {
    setQuery("netWorth.computeComparison", {
      from: {
        date: "2023-06-01",
        snapshotDate: "2023-06-01",
        netWorth: null,
        balancesFrom: null,
      },
      to,
      absoluteChange: null,
      percentChange: null,
      categories: [{ label: "Cash", from: null, to: 30_000, delta: null }],
      portfolioBreakdown: [],
    });
    open();
    expect(
      screen.getByText("Other balances: no year-end recorded by then"),
    ).toBeTruthy();
    // The date's net worth, the change, Cash's two cells and Net Worth's two.
    expect(screen.getAllByText("Not recorded")).toHaveLength(6);
    expect(screen.queryByText("$0.00")).toBeNull();
  });
});
