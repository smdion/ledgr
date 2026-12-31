/**
 * The year table's Spending and Gap to Retirement budget cells, and the budget line above the
 * table, on rows of a real run of an invented household with the year's money set by hand.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  FirstYearBudgetLine,
  SpendingCells,
} from "@/components/retirement-projection/table/spending-cells";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineDecumulationYear,
  EngineYearProjection,
} from "@/lib/pure/engine/types";
import { annAndBo } from "../projection-household";

const years = calculateProjection(annAndBo()).projectionByYear;
const working = years.find((y) => y.phase !== "decumulation")!;
const retired = years.find(
  (y): y is EngineDecumulationYear => y.phase === "decumulation",
)!;

/** That retired year on a $60,000 budget, spending `amount` under a strategy sized from the
 *  balance. */
const spends = (amount: number): EngineDecumulationYear => ({
  ...retired,
  proRateFraction: null,
  withdrawalSized: true,
  amountFromBalance: true,
  spending: amount,
  budgetOnlyExpenses: 60_000,
});

/** Halves every amount, so a figure that skipped the Dollars choice shows. */
const half = (value: number) => value / 2;

const cellsOf = (yearRow: EngineYearProjection) => {
  render(
    <TooltipProvider>
      <table>
        <tbody>
          <tr>
            <SpendingCells yearRow={yearRow} deflate={half} />
          </tr>
        </tbody>
      </table>
    </TooltipProvider>,
  );
  return screen.getAllByRole("cell");
};

describe("SpendingCells", () => {
  it.each([
    [66_000, "$33,000.00", "+$3,000.00"],
    [51_000, "$25,500.00", "−$4,500.00"],
    [60_000, "$30,000.00", "$0.00"],
  ])("a year spending %d against 60,000", (amount, spending, gap) => {
    const cells = cellsOf(spends(amount));
    expect(cells.map((c) => c.textContent)).toEqual([spending, gap]);
  });

  it("the gap's tooltip gives the year's budget", () => {
    const [, gap] = cellsOf(spends(66_000));
    fireEvent.focus(gap!);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      `Retirement budget for ${retired.year}: $30,000.00`,
    );
  });

  it("a working year shows a dash", () => {
    expect(cellsOf(working).map((c) => c.textContent)).toEqual(["—", "—"]);
  });

  it("a retired year with none of it left shows a dash", () => {
    const cells = cellsOf({ ...spends(0), proRateFraction: 0 });
    expect(cells.map((c) => c.textContent)).toEqual(["—", "—"]);
  });
});

describe("FirstYearBudgetLine", () => {
  const line = (years: EngineYearProjection[]) =>
    render(
      <TooltipProvider>
        <FirstYearBudgetLine years={years} deflate={half} dollarMode="real" />
      </TooltipProvider>,
    ).container.textContent;

  it("beside the budget, what a strategy sized from the balance would spend", () => {
    expect(line([working, spends(51_000)])).toContain(
      `Retirement budget in ${retired.year}: $30,000 a year. At this balance, the strategy would spend $25,500.`,
    );
  });

  it("a strategy that spends the budget shows the budget alone", () => {
    const budgeted = { ...spends(60_000), amountFromBalance: false };
    expect(line([budgeted])).toBe(
      `Retirement budget in ${retired.year}: $30,000 a year.`,
    );
  });

  it("shows nothing when no year spends", () => {
    expect(line([working])).toBe("");
  });
});
