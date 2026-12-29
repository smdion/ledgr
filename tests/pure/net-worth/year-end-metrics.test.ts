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
    cashEntered: true,
    houseValue: 0,
    otherAssets: 0,
    homeImprovements: 0,
    mortgageBalance: 0,
    otherLiabilities: 0,
    grossIncome: 0,
    paySoFar: 0,
    combinedAgi: null,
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

  describe("a year whose income isn't known", () => {
    /** 2021 to 2026, $100,000 a year but for 2023, whose net worth is $300,000 each. */
    const scored = (unknownYear: Partial<YearEndRow>, average: boolean) => {
      const rows = [2021, 2022, 2023, 2024, 2025, 2026].map((year) =>
        row(year, {
          portfolioTotal: 300000,
          grossIncome: 100000,
          ...(year === 2023 ? unknownYear : {}),
        }),
      );
      yearEndWealthMetrics(
        rows,
        average ? [{ key: "use_salary_average_3_year", value: 1 }] : [],
        people,
        [],
        basis(0.04, false),
      );
      return rows;
    };
    const unknownYears = (
      rows: YearEndRow[],
      field: "wealthScoreMarket" | "aawScoreCostBasis",
    ) => rows.filter((r) => r[field] === null).map((r) => r.year);

    it("leaves lifetime earnings and the Wealth Score unknown from then on, and its own AAW Score", () => {
      const rows = scored({ grossIncome: null }, false);
      expect(rows.map((r) => r.lifetimeEarnings)).toEqual([
        100000,
        200000,
        null,
        null,
        null,
        null,
      ]);
      expect(rows[1]!.wealthScoreMarket).toBe(1.5);
      expect(unknownYears(rows, "wealthScoreMarket")).toEqual([
        2023, 2024, 2025, 2026,
      ]);
      expect(unknownYears(rows, "aawScoreCostBasis")).toEqual([2023]);
      expect(rows.map((r) => r.scoreIncomeNeeded)).toEqual([
        undefined,
        undefined,
        { wealth: [2023], aaw: [2023] },
        ...Array(3).fill({ wealth: [2023], aaw: [] }),
      ]);
      // Net worth and FI progress don't read income.
      expect(rows[2]).toMatchObject({
        netWorthMarket: 300000,
        fiProgress: 0.2,
      });
    });

    it("with the 3-year average on, leaves the AAW Score unknown while it is in the average", () => {
      const rows = scored({ grossIncome: null }, true);
      expect(unknownYears(rows, "aawScoreCostBasis")).toEqual([
        2023, 2024, 2025,
      ]);
      expect(rows[4]!.scoreIncomeNeeded).toEqual({
        wealth: [2023],
        aaw: [2023],
      });
      expect(rows[5]!.effectiveIncome).toBe(100000);
    });

    it("takes an entered AGI in its place", () => {
      const rows = scored({ grossIncome: null, combinedAgi: 80000 }, false);
      expect(rows[2]!.effectiveIncome).toBe(80000);
      expect(rows[5]!.lifetimeEarnings).toBe(580000);
      expect(rows[5]!.scoreIncomeNeeded).toBeUndefined();
    });

    it("a recorded $0 still counts as no income", () => {
      const rows = scored({ grossIncome: 0 }, true);
      expect(rows[2]!.effectiveIncome).toBe(100000);
      expect(rows[5]!.lifetimeEarnings).toBe(500000);
      expect(unknownYears(rows, "wealthScoreMarket")).toEqual([]);
    });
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
});
