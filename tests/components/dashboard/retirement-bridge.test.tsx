import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RetirementBridge } from "@/components/dashboard/retirement-bridge";

// The help tip carries the bridge's detail — render its lines to check them.
vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ lines }: { lines?: string[] }) => (
    <span data-testid="tip">{lines?.join(" | ")}</span>
  ),
}));

const year = (
  y: number,
  accounts: unknown[],
  o: Record<string, unknown> = {},
) => ({
  year: y,
  age: y - 1989,
  phase: "decumulation",
  afterTaxNeed: 60_000,
  ssIncome: 0,
  deliveredAfterTax: 60_000,
  unmetNeedMaterial: false,
  penaltyAvoidedShortfall: 0,
  nonRetirementShortfall: 0,
  penaltyCost: 0,
  projectedExpenses: 60_000,
  budgetOnlyExpenses: 60_000,
  rothConversionAmount: 0,
  penaltyLockedStillExcluded: 1,
  individualAccountBalances: accounts,
  ...o,
});
const brokerage = {
  name: "Taxable",
  category: "brokerage",
  taxType: "afterTax",
  parentCategory: "Retirement",
  balance: 300_000,
  draw: {
    withdrawal: 60_000,
    penaltyFreeAmount: 300_000,
    penaltyExposedAmount: 0,
  },
};
const locked = {
  name: "IRA",
  category: "ira",
  taxType: "preTax",
  ownerName: "Pat",
  ownerPersonId: 1,
  parentCategory: "Retirement",
  balance: 500_000,
  draw: { withdrawal: 0, penaltyFreeAmount: 0, penaltyExposedAmount: 500_000 },
};

const PEOPLE = [
  { name: "Pat", birthYear: 1989 },
  { name: "Sam", birthYear: 1991 },
];
const NO_INFLATION = {
  planStart: { year: 2026, yearShareLeft: 0.5 },
  annualInflation: 0,
};

describe("RetirementBridge", () => {
  it("covered: the years, the verdict, where the money is and when locked money opens", () => {
    render(
      <RetirementBridge
        people={PEOPLE}
        prices={NO_INFLATION}
        projection={
          [
            year(2044, [brokerage, locked]),
            year(2045, [brokerage, locked]),
            year(2046, [brokerage], { penaltyLockedStillExcluded: 0 }),
          ] as never
        }
      />,
    );
    // The verdict links to where it's shown in detail.
    expect(
      screen.getByRole("link", { name: "Covered" }).getAttribute("href"),
    ).toBe("/tax-buckets?focus=earlyAccess");
    expect(
      screen.getByText("2044–2045 · while some retirement money is locked"),
    ).toBeTruthy();
    expect(screen.getByText("Tightest: 2044, $240k to spare")).toBeTruthy();
    const tip = screen.getByTestId("tip").textContent;
    expect(tip).toMatch(/Reachable in 2044: Brokerage \$300k/);
    expect(tip).toMatch(/Opens: Pat in 2046 \(Pat 57, Sam 55\)/);
  });

  it("short because money is locked: says so and what helps", () => {
    render(
      <RetirementBridge
        people={PEOPLE}
        prices={NO_INFLATION}
        projection={
          [
            year(2044, [locked], {
              unmetNeedMaterial: true,
              penaltyAvoidedShortfall: 60_000,
              deliveredAfterTax: 0,
            }),
          ] as never
        }
      />,
    );
    expect(
      screen.getByRole("link", { name: "Short" }).getAttribute("href"),
    ).toBe("/retirement?focus=projectionYear&focusId=2044");
    expect(screen.getByText("1 of 1 yr · 2044")).toBeTruthy();
    expect(screen.getByText(/^Money is locked: retire later/)).toBeTruthy();
  });

  it("shows the amounts in today's dollars, by the run's inflation", () => {
    render(
      <RetirementBridge
        people={PEOPLE}
        prices={{
          planStart: { year: 2042, yearShareLeft: 0 },
          annualInflation: 0.1,
        }}
        projection={[year(2044, [brokerage, locked])] as never}
      />,
    );
    // 2044's $240k left ÷ 1.1² and the $300k reachable at 2043's close ÷ 1.1.
    expect(screen.getByText("Tightest: 2044, $198k to spare")).toBeTruthy();
    const tip = screen.getByTestId("tip").textContent;
    expect(tip).toMatch(/Reachable in 2044: Brokerage \$273k/);
    expect(tip).toMatch(/amounts here are in today's dollars/);
    expect(screen.getByText("2044").getAttribute("title")).toMatch(
      /, in today's dollars$/,
    );
  });

  it("nothing to show without the engine's eligibility figures", () => {
    const { container } = render(
      <RetirementBridge
        people={PEOPLE}
        prices={NO_INFLATION}
        projection={
          [year(2044, [], { penaltyLockedStillExcluded: undefined })] as never
        }
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});
