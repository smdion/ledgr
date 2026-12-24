/**
 * The Relocation tool's year table: a purchase is marked in its year only when
 * the move shown buys it.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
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

const table = (moveYear: number | null) => (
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
        projectionRows,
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
                  hasAdjustment: false,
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
});
