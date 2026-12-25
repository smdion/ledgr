/**
 * The Expenses summary tiles: money in whole dollars, and the Left Over
 * share's band named in a word beside its colour.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExpenseSummaryTiles } from "@/components/expenses/expense-summary-tiles";
import { leftOverBand } from "@/lib/config/display-labels/expenses-left-over";

const tiles = (income: number | null, totalActual: number) =>
  render(
    <ExpenseSummaryTiles
      income={income}
      extra={0}
      totalBudgeted={4321.6}
      totalActual={totalActual}
      noIncomeNote="no paycheck"
    />,
  );

describe("ExpenseSummaryTiles", () => {
  it("shows the tiles' money in whole dollars", () => {
    tiles(6000.4, 3999.75);
    expect(screen.getByText("$6,000")).toBeTruthy();
    expect(screen.getByText("$4,322")).toBeTruthy();
    expect(screen.getByText("$4,000")).toBeTruthy();
    expect(screen.getByText("$2,001 left over")).toBeTruthy();
  });

  it.each([
    [10000, 7000, "Strong"],
    [10000, 8500, "Thin"],
    [10000, 9500, "Short"],
    [10000, 12000, "Short"],
  ])("names the band of %d income, %d spent: %s", (income, spent, word) => {
    tiles(income, spent);
    expect(screen.getByText(word)).toBeTruthy();
  });

  it("shows no band without income", () => {
    tiles(null, 500);
    for (const word of ["Strong", "Thin", "Short"])
      expect(screen.queryByText(word)).toBeNull();
    expect(screen.getByText("no paycheck")).toBeTruthy();
  });

  it("puts the band edges at 20% and 10%", () => {
    expect(leftOverBand(0.2)).toBe("strong");
    expect(leftOverBand(0.1999)).toBe("thin");
    expect(leftOverBand(0.1)).toBe("thin");
    expect(leftOverBand(0.0999)).toBe("short");
  });
});
