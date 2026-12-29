/**
 * The Relocation tool's year table: a purchase or a year adjustment is marked
 * in its year only when the move shown makes it, and the legend names the move.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen, within } from "@testing-library/react";
import { RelocationProjectionTable } from "@/components/tools/relocation/projection-table";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

type Props = ComponentProps<typeof RelocationProjectionTable>;
type Engine = NonNullable<Props["engineResult"]>;

const HOME_YEAR = 2029;
const years = [2026, 2027, 2028, 2029, 2030, 2031];
const impact = (year: number) => (year === HOME_YEAR ? -60000 : 0);

const projectionRows: Engine["projectionRows"] = years.map((year) => ({
  year,
  age: year - 1993,
  currentContribution: 10000,
  currentBalance: 100000,
  relocationContribution: 10000,
  relocationBalance: 100000,
  delta: 0,
  relocationExpenses: 48000,
  hasAdjustment: false,
  largePurchaseImpact: impact(year),
}));

const ADJUSTED = 2028;
const EARLIEST = 2027;

/** The path of a move in a year; its balances differ from the move-now rows' $100,000. */
const pathOf = (
  moveYear: number,
  adjusted: boolean,
): NonNullable<Engine["blended"]> => ({
  rows: years.map((year) => ({
    year,
    age: year - 1993,
    balance: 90000,
    contribution: 10000,
    expenses: 48000,
    phase: year >= moveYear ? "relocation" : "current",
    hasAdjustment: adjusted && year >= moveYear && year === ADJUSTED,
    largePurchaseImpact: year >= moveYear ? impact(year) : 0,
  })),
  balanceAtRetirement: 90000,
  problem: null,
});

const table = (
  moveYear: number | null,
  adjusted = false,
  engine: Partial<Engine> = {},
) => (
  <RelocationProjectionTable
    showRelocAllYears
    setShowRelocAllYears={() => {}}
    relocYearAdjustments={[]}
    relocLargePurchases={[
      {
        id: "home",
        name: "Lake house",
        purchasePrice: 300000,
        purchaseYear: HOME_YEAR,
      },
    ]}
    peopleLookup={undefined}
    displayAge={() => null}
    ageTooltip={() => undefined}
    engineResult={
      {
        projectionRows: projectionRows.map((r) => ({
          ...r,
          hasAdjustment: adjusted && r.year === ADJUSTED,
        })),
        earliestRelocateYear: EARLIEST,
        move:
          moveYear === null
            ? { year: EARLIEST, source: "earliest" }
            : { year: moveYear, source: "planned" },
        currentFiYear: null,
        relocationFiYear: null,
        blended: pathOf(moveYear ?? EARLIEST, adjusted),
        ...engine,
      } as Engine
    }
    moveYear={moveYear}
  />
);

const homeRow = () =>
  screen.getByRole("cell", { name: String(HOME_YEAR) }).closest("tr")!;
const marked = () => ({
  row: homeRow().className.includes("bg-orange-50"),
  cash: screen.queryByTitle(/^Investments: /) !== null,
});

describe("RelocationProjectionTable", () => {
  it("marks a purchase's year when the move buys it, or with no move year", () => {
    const { rerender } = render(table(null));
    expect(marked()).toEqual({ row: true, cash: true });
    rerender(table(2028));
    expect(marked()).toEqual({ row: true, cash: true });
  });

  it("doesn't mark a purchase the move skips as bought", () => {
    render(table(2030));
    expect(marked()).toEqual({ row: false, cash: false });
  });

  it("with a planned move year, the legend names the switch year and keeps the FI markers' key", () => {
    const { rerender } = render(table(null));
    const legend = () => ({
      earliest:
        screen.queryByText(
          "Earliest year to relocate and still retire on budget",
        ) !== null,
      planned:
        screen.queryByText(
          "Year the path switches to the relocation budget",
        ) !== null,
      fi: screen.queryAllByText("FI (relocation)").length > 0,
    });
    expect(legend()).toEqual({ earliest: true, planned: false, fi: true });
    rerender(table(2030));
    expect(legend()).toEqual({ earliest: false, planned: true, fi: true });
  });

  it("marks a year adjustment only when the move shown makes it", () => {
    const adjustedRow = () =>
      screen.getByRole("cell", { name: String(ADJUSTED) }).closest("tr")!;
    const shown = () => ({
      blue: adjustedRow().className.includes("bg-blue-50"),
      star: within(adjustedRow()).queryByText("*") !== null,
    });
    const { rerender } = render(table(null, true));
    expect(shown()).toEqual({ blue: true, star: true });
    rerender(table(2027, true));
    expect(shown()).toEqual({ blue: true, star: true });
    // A move after the adjustment's year never makes it.
    rerender(table(2030, true));
    expect(shown()).toEqual({ blue: false, star: false });
  });

  const rowOf = (year: number) =>
    screen.getByRole("cell", { name: String(year) }).closest("tr")!;

  it("MOVE marks the move the projection names: the planned year, else the earliest move", () => {
    const { rerender } = render(table(null));
    expect(within(rowOf(EARLIEST)).queryByText("MOVE")).not.toBeNull();
    rerender(table(2030));
    expect(within(rowOf(2030)).queryByText("MOVE")).not.toBeNull();
    expect(within(rowOf(EARLIEST)).queryByText("MOVE")).toBeNull();
  });

  it("with no planned year, the Move columns, purchases and heading follow the earliest move", () => {
    const at = (year: number): Partial<Engine> => ({
      earliestRelocateYear: year,
      move: { year, source: "earliest" },
      blended: pathOf(year, false),
    });
    const { rerender } = render(table(null, false, at(2030)));
    const heading = (text: string) =>
      screen.queryByRole("columnheader", { name: new RegExp(text) }) !== null;
    expect(heading("Move 2030 Balance")).toBe(true);
    expect(within(rowOf(2031)).getAllByRole("cell")[5]!.textContent).not.toBe(
      within(rowOf(2031)).getAllByRole("cell")[3]!.textContent,
    );
    // The 2029 home is dated before the move, so it is never bought.
    expect(marked()).toEqual({ row: false, cash: false });
    // No move works: a move now, which buys it.
    rerender(
      table(null, false, {
        earliestRelocateYear: null,
        move: null,
        blended: null,
      }),
    );
    expect(heading("Move Path Balance")).toBe(true);
    expect(marked()).toEqual({ row: true, cash: true });
  });

  it("shows the projection's figures as they come, with no second basis to switch to", () => {
    render(table(2028));
    // $48,000 a year is $4,000 a month.
    expect(within(homeRow()).getAllByRole("cell")[7]!.textContent).toBe(
      "$4,000.00/mo$",
    );
    expect(screen.getByTitle(/^Investments: /).title).toBe(
      "Investments: -$60,000.00",
    );
    expect(screen.queryByRole("switch", { name: "Today's $" })).toBeNull();
  });

  it("marks each side's FI year from the projection", () => {
    render(table(2027, false, { currentFiYear: 2030, relocationFiYear: 2031 }));
    expect(within(rowOf(2030)).queryByText("FI")).not.toBeNull();
    expect(within(rowOf(2031)).queryByText("FI (relocation)")).not.toBeNull();
    expect(within(rowOf(2031)).queryByText("FI not reached")).toBeNull();
  });
});
