/**
 * Savings' monthly balances with past months shown and funds hidden: the "N hidden" column holds
 * the hidden funds' total. A past month has a balance only for the funds a sync recorded then.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { SavingsTrajectoryTable } from "@/components/savings/savings-trajectory-table";
import type { GoalProjection } from "@/components/savings/types";

vi.mock("@/lib/trpc", () => ({
  trpc: {
    savings: {
      getMonthlyHistory: {
        useQuery: () => ({
          data: {
            rows: [
              { goalId: 1, monthDate: "2026-02-01", balance: 900 },
              { goalId: 1, monthDate: "2026-03-01", balance: 1000 },
              { goalId: 2, monthDate: "2026-03-01", balance: 250 },
            ],
          },
        }),
      },
    },
  },
}));

beforeEach(() =>
  localStorage.setItem("ledgr:savings:historyWindow", JSON.stringify("all")),
);
afterEach(() => localStorage.clear());

function goal(goalId: number, name: string): GoalProjection {
  return {
    name,
    goalId,
    current: 1000,
    target: 6000,
    targetMode: "fixed",
    targetDate: null,
    efundNeeded: null,
    monthlyAllocation: 50,
    monthlyAllocations: [50],
    balances: [1050],
    monthEvents: [null],
    hasOverride: [false],
  };
}

function mount(hidden: number[]) {
  render(
    <SavingsTrajectoryTable
      goalProjections={[goal(1, "Vacation"), goal(2, "Roof"), goal(3, "Car")]}
      monthDates={[new Date(2026, 3, 1)]}
      hiddenGoalIds={new Set(hidden)}
    />,
  );
}

describe("SavingsTrajectoryTable with past months", () => {
  it.each([[[]], [[2]]])(
    "runs the Projected divider across every column with funds %j hidden",
    (hidden) => {
      mount(hidden);
      const divider = screen.getByText(/─ Projected ─/) as HTMLTableCellElement;
      expect(divider.colSpan).toBe(screen.getAllByRole("columnheader").length);
    },
  );

  // February has a balance for Vacation only, March for Vacation and Roof, neither for Car.
  it.each([
    ["every hidden fund recorded", [1], "$900.00", "$1,000.00"],
    ["none recorded", [3], "—", "—"],
    ["none recorded in one month", [2], "—", "$250.00"],
    ["part recorded", [1, 2], "$900.00 part not recorded", "$1,250.00"],
  ])("totals hidden funds with %s", (_, hidden, february, march) => {
    mount(hidden);
    const total = (month: string) =>
      screen.getByText(month).closest("tr")!.lastElementChild!.textContent;
    expect(total("Feb 1 '26")).toBe(february);
    expect(total("Mar 1 '26")).toBe(march);
  });
});
