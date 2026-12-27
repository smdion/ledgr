/** A year's return cell and its note (household/C35's display side). Invented figures. */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@radix-ui/react-tooltip";
import { ReturnFigure } from "@/components/performance/return-figure";

const row = (
  annualReturnPct: number | null,
  beginningBalance: number,
  distributions = 0,
) => ({
  annualReturnPct,
  beginningBalance,
  totalContributions: 0,
  distributions,
  fees: 0,
  rollovers: 0,
});

const renderFigure = (props: Parameters<typeof ReturnFigure>[0]) =>
  render(
    <TooltipProvider>
      <ReturnFigure {...props} />
    </TooltipProvider>,
  );

describe("ReturnFigure", () => {
  it("shows a return on capital below zero as computed, with its note", () => {
    renderFigure({ row: row(-4_000 / 1_500, 1_000, 5_000) });
    expect(screen.getByText("-266.7%", { exact: false })).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        /Large withdrawals make this % unreliable.*Linked returns leave this year out/,
      ),
    ).toBeInTheDocument();
  });

  it("shows a dash with a note when the capital is zero", () => {
    renderFigure({ row: row(null, 1_000, 2_000) });
    expect(screen.getByText("—", { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText(/^No return/)).toBeInTheDocument();
  });

  it("leaves the linking clause off a row linked returns don't read", () => {
    renderFigure({ row: row(null, 1_000, 2_000), linked: false });
    expect(screen.getByLabelText(/^No return/)).not.toHaveAccessibleName(
      /Linked returns/,
    );
  });

  const lateMoney = {
    ...row(10_000 / 150_000, 100_000),
    totalContributions: 100_000,
  };

  it("says timing matters, with the return by date, and keeps today's return", () => {
    renderFigure({
      row: {
        ...lateMoney,
        timing: { kind: "matters", byDate: 0.080044, through: null },
      },
    });
    expect(screen.getByText("6.7%", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Timing matters")).toBeInTheDocument();
    expect(screen.getByText("8.0% by date")).toBeInTheDocument();
    expect(screen.getByRole("button")).toHaveAccessibleName(
      "Money didn't move evenly this year, so the 6.7% is off. Counting each amount from the day it arrived or left, the return is 8.0%.",
    );
  });

  it("says so far, through the update day, in the year in progress", () => {
    renderFigure({
      row: {
        ...lateMoney,
        annualReturnPct: 0.06,
        timing: { kind: "matters", byDate: 0.077571, through: "2026-06-30" },
      },
    });
    expect(screen.getByText("7.8% by date so far")).toBeInTheDocument();
    expect(screen.getByRole("button")).toHaveAccessibleName(
      "Money hasn't moved evenly so far this year, so the 6.0% is off. Counting each amount from the day it arrived or left, the return through June 30 is 7.8%.",
    );
  });

  it.each([
    [
      { firstDay: 0.075103, lastDay: 0.15, through: null },
      "If it had all moved on January 1, the return would be 7.5%. If on December 31, 15.0%.",
    ],
    [
      { firstDay: 0.075103, lastDay: 0.15, through: "2026-06-30" },
      "If it had all moved on January 1, the return would be 7.5%. If on June 30, 15.0%.",
    ],
    [
      { firstDay: 0.075103, lastDay: null, through: null },
      "If it had all moved on January 1, the return would be 7.5%.",
    ],
    [
      { firstDay: null, lastDay: 0.15, through: null },
      "If it had all moved on December 31, the return would be 15.0%.",
    ],
  ])("says timing isn't known, with the ends it has (%#)", (ends, says) => {
    renderFigure({
      row: {
        ...lateMoney,
        annualReturnPct: 0.1,
        timing: { kind: "unknown", ...ends },
      },
    });
    expect(screen.getByText("Timing not known")).toBeInTheDocument();
    expect(screen.queryByText(/by date/)).toBeNull();
    expect(screen.getByRole("button")).toHaveAccessibleName(
      `Ledgr has this year's totals but not the dates, so the 10.0% assumes money moved evenly. ${says}`,
    );
  });

  it("adds no note on capital above zero", () => {
    renderFigure({ row: row(0.1, 1_000) });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
