/**
 * Brokerage's year-by-year hovers show the dollars their cells show: a flow
 * in its year's prices, a balance at its year's close. Inflation is 21% and
 * half of 2026 is ahead, so a 2027 flow is worth 1 / 1.21 today, the 2026
 * close 1 / 1.1 and the 2027 close 1 / 1.331.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { BrokerageGoalYear } from "@/lib/pure/savings/brokerage-goals";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import type { DollarBasis } from "@/lib/config/enum-values";

vi.mock("@/components/ui/tooltip", async (original) => ({
  ...(await original<typeof import("@/components/ui/tooltip")>()),
  Tooltip: ({
    children,
    content,
  }: {
    children: ReactNode;
    content: ReactNode;
  }) => (
    <>
      {children}
      <div data-testid="hover">{content}</div>
    </>
  ),
}));

import { TooltipProvider } from "@/components/ui/tooltip";
import { YearByYearTable } from "@/app/(dashboard)/brokerage/brokerage-year-table";

const year2026: BrokerageGoalYear = {
  year: 2026,
  contribution: 0,
  employerMatch: 0,
  overflow: 0,
  ramp: 0,
  growth: 0,
  goalWithdrawals: [],
  plannedWithdrawals: [],
  totalWithdrawal: 0,
  totalTaxCost: 0,
  endBalance: 88_000,
  endBasis: 60_000,
  unrealizedGain: 28_000,
  proRateFraction: null,
  returnRate: 0.07,
  annualizedReturnRate: 0.07,
  individualAccounts: [],
};
const draw = {
  name: "Roof",
  amount: 6_050,
  basisPortion: 3_630,
  gainsPortion: 2_420,
  taxCost: 605,
};
const year2027: BrokerageGoalYear = {
  ...year2026,
  year: 2027,
  contribution: 12_100,
  employerMatch: 2_420,
  overflow: 3_630,
  ramp: 1_210,
  growth: 24_200,
  plannedWithdrawals: [draw],
  totalWithdrawal: 6_050,
  totalTaxCost: 605,
  endBalance: 133_100,
  individualAccounts: [
    {
      name: "Alex Brokerage",
      category: "brokerage",
      balance: 133_100,
      contribution: 14_520,
      intentionalContribution: 10_890,
      overflowContribution: 3_630,
      employerMatch: 2_420,
      growth: 24_200,
    },
  ],
};

/** The 2027 row's hovers, in column order. */
function hovers(mode: DollarBasis) {
  const deflate = viewDeflator(mode, {
    planStart: { year: 2026, yearShareLeft: 0.5 },
    annualInflation: 0.21,
  });
  render(
    <TooltipProvider>
      <YearByYearTable years={[year2026, year2027]} deflate={deflate} />
    </TooltipProvider>,
  );
  return screen.getAllByTestId("hover").map((hover) => hover.textContent);
}

/** The dollar amounts a hover names, in order. */
const amounts = (hover: string | null | undefined) =>
  (hover ?? "").match(/\$[\d,]+(\.\d+)?/g);

describe("YearByYearTable's hovers", () => {
  it("show Today's $ amounts in the Today's $ view", () => {
    const [contributions, overflow, growth, withdrawals, balance] =
      hovers("real");
    expect(new Set(amounts(contributions))).toEqual(
      new Set(["$9,000.00", "$2,000.00", "$1,000.00", "$10,000.00"]),
    );
    expect(new Set(amounts(overflow))).toEqual(new Set(["$3,000.00"]));
    expect(new Set(amounts(growth))).toEqual(new Set(["$20,000.00"]));
    expect(new Set(amounts(withdrawals))).toEqual(
      new Set(["$5,000.00", "$3,000.00", "$2,000.00", "$500.00"]),
    );
    // The close, its change from 2026's close ($80,000), and the year's flows.
    expect(amounts(balance)).toEqual([
      "$100,000.00",
      "$100,000.00",
      "$20,000.00",
      "$13,000.00",
      "$20,000.00",
      "$5,000.00",
    ]);
  });

  // One person, 30, has $50,000 on January 1 and puts in $6,000 this year at 7%: 56,000 × 7% =
  // $3,920 of growth, so $59,920 at the close and $9,920 more than it started with.
  it("count the first year's change from today's balance", () => {
    const first: BrokerageGoalYear = {
      ...year2026,
      contribution: 6_000,
      growth: 3_920,
      endBalance: 59_920,
      individualAccounts: [
        {
          name: "Alex Brokerage",
          category: "brokerage",
          balance: 59_920,
          contribution: 6_000,
          employerMatch: 0,
          growth: 3_920,
        },
      ],
    };
    render(
      <TooltipProvider>
        <YearByYearTable years={[first]} deflate={(amount) => amount} />
      </TooltipProvider>,
    );
    const balance = screen.getAllByTestId("hover").at(-1)!.textContent;
    expect(balance).toContain("Change: +$9,920.00");
  });

  // 1 of 12 months left puts in 200 here: 12 times that isn't the year's money.
  it("show a part year's own money, never scaled up to a year", () => {
    render(
      <TooltipProvider>
        <YearByYearTable
          years={[{ ...year2027, contribution: 200, proRateFraction: 1 / 12 }]}
          deflate={(amount) => amount}
        />
      </TooltipProvider>,
    );
    const [contributions] = screen.getAllByTestId("hover");
    expect(contributions!.textContent).toContain("$200");
    expect(contributions!.textContent).not.toMatch(/Pro-rated|\/yr/);
  });

  it.each([
    { proRateFraction: null, returnRate: 0.07, says: "7.0% return" },
    {
      proRateFraction: 0.5,
      returnRate: 0.0344,
      says: "3.4% return (7.0% annual)",
    },
    { proRateFraction: 0, returnRate: 0, says: "0.0% return (7.0% annual)" },
    // A retired year states no fraction, and its part year grows by its share too.
    {
      proRateFraction: null,
      returnRate: 0.001,
      says: "0.1% return (7.0% annual)",
    },
  ])(
    "name the yearly return beside a part year's: $says",
    ({ proRateFraction, returnRate, says }) => {
      const year = { ...year2027, proRateFraction, returnRate };
      render(
        <TooltipProvider>
          <YearByYearTable years={[year]} deflate={(amount) => amount} />
        </TooltipProvider>,
      );
      const tips = screen.getAllByTestId("hover").map((h) => h.textContent);
      const returns = tips.filter((tip) => tip?.includes(" return"));
      expect(returns).toHaveLength(2);
      for (const tip of returns) {
        expect(tip).toContain(says);
        if (returnRate === 0.07) expect(tip).not.toContain("annual");
      }
    },
  );

  it("show each year's own amounts in the Future $ view", () => {
    const balance = hovers("nominal").at(-1);
    expect(amounts(balance)).toEqual([
      "$133,100.00",
      "$133,100.00",
      "$45,100.00",
      "$15,730.00",
      "$24,200.00",
      "$6,050.00",
    ]);
  });
});
