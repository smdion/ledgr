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
  nonRetirementShortfall: 0,
  penaltyCost: 0,
  projectedExpenses: 60_000,
  budgetOnlyExpenses: 60_000,
  rothConversionAmount: 0,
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
            year(2046, [brokerage]),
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

  it("covered with a penalty: open money runs out and locked money pays the rest", () => {
    render(
      <RetirementBridge
        people={PEOPLE}
        prices={NO_INFLATION}
        projection={
          [
            year(2044, [brokerage, locked]),
            year(2045, [locked], { penaltyCost: 7_000 }),
          ] as never
        }
      />,
    );
    expect(
      screen
        .getByRole("link", { name: "Covered with a penalty" })
        .getAttribute("href"),
    ).toBe("/tax-buckets?focus=earlyAccess");
    expect(
      screen.getByText(
        "Open money runs out: locked money pays the rest, with $7k of penalties",
      ),
    ).toBeTruthy();
    // Only the year that pays the penalty is marked with it.
    expect(screen.getByText("2044").getAttribute("title")).not.toMatch(
      /penalty/,
    );
    expect(screen.getByText("2045").getAttribute("title")).toMatch(
      /, with a \$7,000 penalty, in today's dollars$/,
    );
    expect(screen.getByTestId("tip").textContent).toMatch(
      /Note: Includes \$7k of early-withdrawal penalties\. \| Note: Not covered: Roth conversion ladders/,
    );
  });

  it("short because retirement money runs out, locked money included: says so and what helps", () => {
    render(
      <RetirementBridge
        people={PEOPLE}
        prices={NO_INFLATION}
        projection={
          [
            year(2044, [locked], {
              unmetNeedMaterial: true,
              deliveredAfterTax: 30_000,
              penaltyCost: 5_000,
            }),
          ] as never
        }
      />,
    );
    expect(
      screen.getByRole("link", { name: "Short" }).getAttribute("href"),
    ).toBe("/retirement?focus=projectionYear&focusId=2044");
    expect(screen.getByText("1 of 1 yr · 2044")).toBeTruthy();
    expect(
      screen.getByText(
        /^Not enough retirement money to draw, locked money included/,
      ),
    ).toBeTruthy();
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
    expect(tip).toMatch(/in today's dollars, as the nest egg is/);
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
          [
            year(2044, [{ ...brokerage, draw: { withdrawal: 60_000 } }]),
          ] as never
        }
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});
