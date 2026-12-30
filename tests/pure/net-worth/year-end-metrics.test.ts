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
    vsIncomeEarned: { market: null, costBasis: null, years: 0, needed: [] },
    fiProgress: 0,
    fiTarget: 0,
    fiTargetNotRecorded: false,
    netWorthMarket: 0,
    netWorthCostBasis: 0,
    houseValueCostBasis: 0,
    averageAge: 0,
    effectiveIncome: 0,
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
  it("sorts the rows and fills each one's ages, income and cost-basis figures", () => {
    const rows = history();
    yearEndWealthMetrics(
      rows,
      people,
      [{ isActive: true, propertyValuePurchase: "350000" }],
      basis(0.035, false),
    );
    expect(rows.map((r) => r.year)).toEqual([2024, 2025]);
    const [first, second] = rows;
    expect(first).toMatchObject({
      averageAge: 42,
      effectiveIncome: 120000,
      houseValueCostBasis: 0,
      netWorthCostBasis: 250000,
      annualExpenses: 60000,
      fiRate: 0.035,
      fiRateIsDefault: false,
    });
    expect(second).toMatchObject({
      averageAge: 43,
      effectiveIncome: (120000 + 150000) / 2,
      houseValueCostBasis: 360000,
      netWorthCostBasis: 300000 + 20000 + 360000 - 250000 - 5000,
    });
  });

  describe("the Wealth Score, worked by hand from Money Guy's rule", () => {
    /** The last year's score for one person, given each year's income up to 2026. */
    const scoreOf = (
      birthYear: number,
      portfolioTotal: number,
      incomes: number[],
    ) => {
      const rows = incomes.map((grossIncome, i) =>
        row(2027 - incomes.length + i, { portfolioTotal, grossIncome }),
      );
      yearEndWealthMetrics(
        rows,
        [{ dateOfBirth: `${birthYear}-05-20` }],
        [],
        basis(0.04, false),
      );
      return rows.at(-1)!.wealthScoreMarket;
    };

    it("averages the last three years' income, and no year before them", () => {
      // 510,000 ÷ (46 × 110,000 ÷ 10)
      const expected = 510_000 / 506_000;
      const raises = [100_000, 110_000, 120_000];
      expect(scoreOf(1980, 510_000, raises)).toBeCloseTo(expected, 6);
      expect(scoreOf(1980, 510_000, [20_000, ...raises])).toBeCloseTo(
        expected,
        6,
      );
    });

    it("averages the years there are, with fewer than three on record", () => {
      // 50,000 ÷ (29 × 65,000 ÷ 21)
      expect(scoreOf(1997, 50_000, [65_000])).toBeCloseTo(0.557, 3);
    });

    it("counts a short last year of work in the average", () => {
      // 900,000 ÷ (62 × 73,333.33 ÷ 10), not ÷ (62 × 20,000 ÷ 10)
      expect(scoreOf(1964, 900_000, [100_000, 100_000, 20_000])).toBeCloseTo(
        1.979,
        3,
      );
    });

    it("gives no score in a year with no pay, whatever came before", () => {
      expect(scoreOf(1959, 1_290_000, [100_000, 100_000, 0])).toBeNull();
    });
  });

  describe("a year whose income isn't known", () => {
    /** 2021 to 2026, $100,000 a year but for 2023, whose net worth is $300,000 each. */
    const scored = (unknownYear: Partial<YearEndRow>) => {
      const rows = [2021, 2022, 2023, 2024, 2025, 2026].map((year) =>
        row(year, {
          portfolioTotal: 300000,
          grossIncome: 100000,
          ...(year === 2023 ? unknownYear : {}),
        }),
      );
      yearEndWealthMetrics(rows, people, [], basis(0.04, false));
      return rows;
    };
    const unscoredYears = (rows: YearEndRow[]) =>
      rows.filter((r) => r.wealthScoreCostBasis === null).map((r) => r.year);

    it("leaves the Wealth Score unknown while it is in the average", () => {
      const rows = scored({ grossIncome: null });
      expect(unscoredYears(rows)).toEqual([2023, 2024, 2025]);
      expect(rows.map((r) => r.scoreIncomeNeeded)).toEqual([
        undefined,
        undefined,
        [2023],
        [2023],
        [2023],
        undefined,
      ]);
      expect(rows[5]!.effectiveIncome).toBe(100000);
      // Net worth and FI progress don't read income.
      expect(rows[2]).toMatchObject({
        netWorthMarket: 300000,
        fiProgress: 0.2,
      });
    });

    it("takes an entered AGI in its place", () => {
      const rows = scored({ grossIncome: null, combinedAgi: 70000 });
      expect(rows[2]!.effectiveIncome).toBe(90000);
      expect(unscoredYears(rows)).toEqual([]);
    });

    it("a recorded $0 is no income: no score that year, and it counts in the average", () => {
      const rows = scored({ grossIncome: 0 });
      expect(unscoredYears(rows)).toEqual([2023]);
      expect(rows[2]!.scoreIncomeNeeded).toBeUndefined();
      expect(rows[4]!.effectiveIncome).toBeCloseTo(200000 / 3, 6);
    });
  });

  describe("net worth vs. income earned, worked by hand", () => {
    /** One person's years up to 2026 on a $510,000 portfolio, given each year's income. */
    const shares = (incomes: (number | null)[]) => {
      const rows = incomes.map((grossIncome, i) =>
        row(2027 - incomes.length + i, {
          portfolioTotal: 510_000,
          grossIncome,
        }),
      );
      yearEndWealthMetrics(
        rows,
        [{ dateOfBirth: "1980-05-20" }],
        [],
        basis(0.04, false),
      );
      return rows.map((r) => r.vsIncomeEarned);
    };

    it("divides by every year's income through the row's own year", () => {
      const [first, , last] = shares([100_000, 110_000, 120_000]);
      // 510,000 ÷ 100,000, then ÷ 330,000
      expect(first).toMatchObject({ market: 5.1, years: 1 });
      expect(last!.market).toBeCloseTo(1.5455, 4);
      expect(last!.years).toBe(3);
    });

    it("keeps its figure in a year with no pay, which isn't one of the years", () => {
      const last = shares([100_000, 110_000, 0]).at(-1)!;
      expect(last.market).toBeCloseTo(510_000 / 210_000, 6);
      expect(last.years).toBe(2);
    });

    it("has none with no pay on record", () => {
      expect(shares([0, 0]).at(-1)).toMatchObject({ market: null, needed: [] });
    });

    it("is unknown from a year whose income isn't known on, and names it", () => {
      const rows = shares([100_000, null, 100_000, 100_000, 100_000]);
      expect(rows.map((r) => r.needed)).toEqual([
        [],
        [2023],
        [2023],
        [2023],
        [2023],
      ]);
      expect(rows.map((r) => r.costBasis !== null)).toEqual([
        true,
        false,
        false,
        false,
        false,
      ]);
    });
  });

  it("gives every row the basis' FI target: its Budget over its rate", () => {
    const rows = history();
    yearEndWealthMetrics(rows, people, [], basis(0.04, false));
    expect(rows.map((r) => r.fiTarget)).toEqual([1500000, 1500000]);
  });

  it("Retirement budget mode: every row's target is (Retirement budget − Social Security) ÷ the FI rate", () => {
    const rows = history();
    const spending = retirementBudgetSpending(70000, [
      { annualAmount: 12000 },
      { annualAmount: 6000, fromSpouseFiling: { annualAmount: 10000 } },
    ]);
    yearEndWealthMetrics(rows, people, [], basis(0.04, false, spending));
    for (const r of rows) expect(r.fiTarget).toBeCloseTo(48000 / 0.04, 2);
  });
});
