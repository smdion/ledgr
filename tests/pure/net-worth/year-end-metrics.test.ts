/**
 * The year-end history's wealth-metric pass (lib/pure/net-worth/
 * year-end-metrics.ts), on an invented two-person household with two
 * stored years. The full rows stay pinned in tests/baseline.
 */
import { describe, expect, it } from "vitest";
import { yearEndWealthMetrics } from "@/lib/pure/net-worth/year-end-metrics";
import type { FiBasis } from "@/lib/pure/net-worth/fi-basis";
import type { YearEndRow } from "@/lib/pure/net-worth/year-end-rows";
import {
  TODAYS_BUDGET_BASIS,
  TODAYS_BUDGET_SPENDING,
  retirementBudgetSpending,
  type FiSpending,
} from "@/lib/pure/net-worth/fi-target";

/** A basis of $60,000 a year at the given rate. */
function basis(
  fiRate: number,
  fiRateIsDefault: boolean,
  spending: FiSpending = TODAYS_BUDGET_SPENDING,
): FiBasis {
  return { annualExpenses: 60000, fiRate, fiRateIsDefault, spending };
}

function row(year: number, fields: Partial<YearEndRow>): YearEndRow {
  return {
    year,
    yearEndDate: `${year}-12-31`,
    isCurrent: false,
    netWorth: 0,
    portfolioTotal: 0,
    portfolioByType: {},
    cash: 0,
    houseValue: 0,
    otherAssets: 0,
    homeImprovements: 0,
    mortgageBalance: 0,
    otherLiabilities: 0,
    grossIncome: 0,
    combinedAgi: 0,
    ssaEarnings: null,
    effectiveTaxRate: null,
    taxesPaid: null,
    propertyTaxes: null,
    perfBeginningBalance: null,
    perfContributions: null,
    perfEmployerMatch: null,
    perfGainLoss: null,
    perfEndingBalance: null,
    perfReturnPct: null,
    perfByAccount: [],
    perfLastUpdated: null,
    snapshotDate: null,
    snapshotAgeDays: null,
    performanceByCategory: {},
    portfolioByTaxLocation: null,
    performanceByParentCategory: {},
    ytdRatio: 1,
    wealthScoreMarket: 0,
    wealthScoreCostBasis: 0,
    aawScoreMarket: 0,
    aawScoreCostBasis: 0,
    fiProgress: 0,
    fiTarget: 0,
    fiTargetNotRecorded: false,
    fiSpendingBasis: TODAYS_BUDGET_BASIS,
    netWorthMarket: 0,
    netWorthCostBasis: 0,
    houseValueCostBasis: 0,
    averageAge: 0,
    effectiveIncome: 0,
    lifetimeEarnings: 0,
    annualExpenses: 0,
    fiRate: 0,
    fiRateIsDefault: false,
    ...fields,
  };
}

const people = [
  { id: 1, isPrimaryUser: true, dateOfBirth: "1980-05-01" },
  { id: 2, isPrimaryUser: false, dateOfBirth: "1984-09-15" },
];

function history() {
  return [
    row(2025, {
      portfolioTotal: 300000,
      cash: 20000,
      houseValue: 400000,
      homeImprovements: 10000,
      mortgageBalance: 250000,
      otherLiabilities: 5000,
      grossIncome: 150000,
    }),
    row(2024, { portfolioTotal: 250000, combinedAgi: 120000 }),
  ];
}

describe("yearEndWealthMetrics", () => {
  it("sorts the rows and fills each one's ages, earnings and cost-basis figures", () => {
    const rows = history();
    yearEndWealthMetrics(
      rows,
      [],
      people,
      [{ isActive: true, propertyValuePurchase: "350000" }],
      basis(0.035, false),
    );
    expect(rows.map((r) => r.year)).toEqual([2024, 2025]);
    const [first, second] = rows;
    expect(first).toMatchObject({
      averageAge: 42,
      effectiveIncome: 120000,
      lifetimeEarnings: 120000,
      houseValueCostBasis: 0,
      netWorthCostBasis: 250000,
      annualExpenses: 60000,
      fiRate: 0.035,
      fiRateIsDefault: false,
    });
    expect(second).toMatchObject({
      averageAge: 43,
      effectiveIncome: 150000,
      lifetimeEarnings: 270000,
      houseValueCostBasis: 360000,
      netWorthCostBasis: 300000 + 20000 + 360000 - 250000 - 5000,
    });
  });

  it("averages the last three years' income when the setting is on", () => {
    const rows = history();
    yearEndWealthMetrics(
      rows,
      [{ key: "use_salary_average_3_year", value: 1 }],
      people,
      [],
      basis(0.04, true),
    );
    expect(rows[1]!.effectiveIncome).toBe(135000);
  });

  it("gives every row the basis' FI target: its Budget over its rate", () => {
    const rows = history();
    yearEndWealthMetrics(rows, [], people, [], basis(0.04, false));
    expect(rows.map((r) => r.fiTarget)).toEqual([1500000, 1500000]);
  });

  it("Retirement budget mode: every row's target is (Retirement budget − Social Security) ÷ the FI rate", () => {
    const rows = history();
    const spending = retirementBudgetSpending(70000, [
      { annualAmount: 12000 },
      { annualAmount: 6000, fromSpouseFiling: { annualAmount: 10000 } },
    ]);
    yearEndWealthMetrics(rows, [], people, [], basis(0.04, false, spending));
    for (const r of rows) expect(r.fiTarget).toBeCloseTo(48000 / 0.04, 2);
  });

  it("carries the spending's basis on every row: its mode and issues, never its amounts", () => {
    const rows = history();
    const spending = {
      ...retirementBudgetSpending(70000, []),
      budgetIssues: ["amount_unreadable" as const],
    };
    yearEndWealthMetrics(rows, [], people, [], basis(0.04, false, spending));
    for (const r of rows)
      expect(r.fiSpendingBasis).toEqual({
        mode: "retirement_budget",
        noProjection: false,
        budgetIssues: ["amount_unreadable"],
      });
    const fallback = history();
    yearEndWealthMetrics(
      fallback,
      [],
      people,
      [],
      basis(0.04, false, { mode: "todays_budget", noProjection: true }),
    );
    for (const r of fallback)
      expect(r.fiSpendingBasis).toEqual({
        mode: "todays_budget",
        noProjection: true,
        budgetIssues: [],
      });
  });
});
