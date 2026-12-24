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

const table = (moveYear: number | null, adjusted = false) => (
  <RelocationProjectionTable
    result={
      {
        current: { fiAge: null },
        relocation: { fiAge: null },
      } as Props["result"]
    }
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
        earliestRelocateYear: null,
        annualInflation: 0.03,
        planStart: { year: 2026, yearShareLeft: 1 },
        blended:
          moveYear === null
            ? null
            : {
                rows: years.map((year) => ({
                  year,
                  age: year - 1993,
                  balance: 100000,
                  contribution: 10000,
                  expenses: 48000,
                  phase: year >= moveYear ? "relocation" : "current",
                  hasAdjustment:
                    adjusted && year >= moveYear && year === ADJUSTED,
                  largePurchaseImpact: year >= moveYear ? impact(year) : 0,
                })),
                balanceAtRetirement: 100000,
                succeeds: true,
              },
      } as Engine
    }
    moveYear={moveYear}
  />
);

const homeRow = () =>
  screen.getByRole("cell", { name: String(HOME_YEAR) }).closest("tr")!;
const marked = () => ({
  row: homeRow().className.includes("bg-orange-50"),
  cash: screen.queryByTitle(/^Portfolio: /) !== null,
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

  it("with a planned move year, the legend names the switch year and keeps the Retire markers' key", () => {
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
      retire: screen.queryAllByText("Retire (reloc)").length > 0,
    });
    expect(legend()).toEqual({ earliest: true, planned: false, retire: true });
    rerender(table(2030));
    expect(legend()).toEqual({ earliest: false, planned: true, retire: true });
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
});
