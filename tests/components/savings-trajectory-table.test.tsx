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
});
