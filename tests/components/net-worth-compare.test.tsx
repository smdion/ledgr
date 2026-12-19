/** The Net Worth Comparison card: each compared amount's figures and sign.
 *  Invented figures. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { NetWorthCompare } from "@/components/net-worth/net-worth-compare";
import { setQuery } from "./trpc-mock";

function open() {
  render(<NetWorthCompare availableYears={[2024, 2025]} />);
  fireEvent.click(screen.getByText(/Net Worth Comparison/));
}

describe("NetWorthCompare", () => {
  it("signs a gain, leaves no change unsigned, and names an off-date snapshot", () => {
    setQuery("netWorth.computeComparison", {
      from: {
        date: "2025-06-01",
        snapshotDate: "2025-05-30",
        netWorth: 100_000,
      },
      to: {
        date: "2026-03-07",
        snapshotDate: "2026-03-07",
        netWorth: 120_000,
      },
      absoluteChange: 20_000,
      percentChange: 0.2,
      categories: [
        { label: "Cash", from: 5_000, to: 5_000, delta: 0 },
        { label: "Mortgage", from: -9_000, to: -9_500, delta: -500 },
      ],
      portfolioBreakdown: [
        { label: "preTax", from: 95_000, to: 115_500, delta: 20_500 },
      ],
      limitations: [],
    });
    open();
    expect(screen.getByText("Snapshot: May 30, 2025")).toBeTruthy();
    expect(screen.queryByText("Snapshot: Mar 7, 2026")).toBeNull();
    // The change under the dates, and the Net Worth row's.
    expect(screen.getAllByText("+$20,000.00")).toHaveLength(2);
    expect(screen.getByText("$0.00")).toBeTruthy();
    expect(screen.getByText("-$500.00")).toBeTruthy();
    expect(screen.getByText("+$20,500.00")).toBeTruthy();
  });
});
