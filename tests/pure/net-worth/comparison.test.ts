/**
 * Net worth at two dates (lib/pure/net-worth/comparison.ts), on an invented
 * household with a home and a loan. Each expected figure is added by hand.
 */
import { describe, expect, it } from "vitest";
import {
  compareNetWorth,
  comparisonPoint,
} from "@/lib/pure/net-worth/comparison";

type Inputs = Parameters<typeof comparisonPoint>[2];

const snapshot = {
  total: 100_000,
  byTaxType: { preTax: 100_000 },
  snapshotDate: "2025-06-01",
};

const yearEnd = (year: number, houseValue: string, mortgageBalance = "0") => ({
  yearEndDate: `${year}-12-31`,
  cash: "10000",
  houseValue,
  otherAssets: "5000",
  otherLiabilities: "2000",
  mortgageBalance,
});

// Interest-free, so each month's payment is all principal.
const loan: Inputs["mortgageLoans"][number] = {
  id: 1,
  name: "Home loan",
  isActive: true,
  refinancedFromId: null,
  paidOffDate: null,
  principalAndInterest: "1000",
  interestRate: "0",
  termYears: 30,
  originalLoanAmount: "360000",
  firstPaymentDate: "2025-03-01",
  apiBalance: null,
  apiBalanceDate: null,
};

const inputs = (over: Partial<Inputs> = {}): Inputs => ({
  home: over.mortgageLoans
    ? { purchasePrice: "400000", estimatedValue: "500000" }
    : null,
  mortgageLoans: [],
  extraPayments: [],
  homeImprovementItems: [],
  yearEnds: [],
  todayBalances: { cash: 30_000, otherAssets: 9_000, otherLiabilities: 4_000 },
  linked: null,
  useMarketValue: true,
  asOf: new Date(2026, 2, 7),
  today: "2026-03-07",
  ...over,
});

describe("comparisonPoint", () => {
  it("values the home at cost with that year-end's improvements", () => {
    const point = comparisonPoint(
      "2025-06-01",
      snapshot,
      inputs({
        mortgageLoans: [{ ...loan, firstPaymentDate: "2020-01-01" }],
        yearEnds: [yearEnd(2024, "450000")],
        homeImprovementItems: [
          { year: 2023, cost: "15000" },
          { year: 2025, cost: "8000" },
        ],
        useMarketValue: false,
      }),
    );
    expect(point.homeValue).toBe(415_000);
  });

  it("counts a home with no mortgage today, at market value and at cost", () => {
    const today = (useMarketValue: boolean) =>
      comparisonPoint(
        "2026-03-07",
        { ...snapshot, snapshotDate: "2026-03-07" },
        inputs({
          home: { purchasePrice: "400000", estimatedValue: "500000" },
          useMarketValue,
        }),
      );
    // 100,000 + 500,000 + 30,000 + 9,000 − 4,000
    expect(today(true)).toMatchObject({
      homeValue: 500_000,
      mortgageBalance: 0,
      netWorth: 635_000,
    });
    expect(today(false).homeValue).toBe(400_000);
  });

  it("reads the year-end's own mortgage for a date before the loans", () => {
    const point = comparisonPoint(
      "2024-06-01",
      snapshot,
      inputs({
        mortgageLoans: [loan],
        yearEnds: [yearEnd(2023, "300000", "180000")],
      }),
    );
    expect(point.mortgageBalance).toBe(180_000);
    // 100,000 + 300,000 + 10,000 + 5,000 − 180,000 − 2,000
    expect(point.netWorth).toBe(233_000);
  });

  it("leaves out a home bought since the year-end, and its mortgage", () => {
    const point = comparisonPoint(
      "2025-06-01",
      snapshot,
      inputs({ mortgageLoans: [loan], yearEnds: [yearEnd(2024, "0")] }),
    );
    expect(point).toMatchObject({
      homeValue: 0,
      mortgageBalance: 0,
      netWorth: 113_000,
      balancesFrom: { from: "yearEnd", year: 2024 },
    });
  });

  it("counts a loan paid off from cash since the year-end once", () => {
    const point = comparisonPoint(
      "2025-06-01",
      snapshot,
      inputs({
        mortgageLoans: [
          {
            ...loan,
            firstPaymentDate: "2023-01-01",
            paidOffDate: "2025-04-01",
          },
        ],
        yearEnds: [yearEnd(2024, "450000")],
      }),
    );
    // 24 payments of 1,000 by the end of 2024
    expect(point.mortgageBalance).toBe(336_000);
    // 100,000 + 450,000 + 10,000 + 5,000 − 336,000 − 2,000
    expect(point.netWorth).toBe(227_000);
  });

  it("records no balance before the first year-end, the mortgage included", () => {
    const loans = inputs({ mortgageLoans: [loan] });
    expect(comparisonPoint("2025-06-01", snapshot, loans)).toMatchObject({
      portfolioTotal: 100_000,
      homeValue: null,
      cash: null,
      mortgageBalance: null,
      netWorth: null,
      balancesFrom: null,
    });
  });
});

describe("compareNetWorth", () => {
  it("with no snapshot at all, investments, net worth and the change are not recorded, never $0", () => {
    const point = (date: string) =>
      comparisonPoint(
        date,
        undefined,
        inputs({ yearEnds: [yearEnd(2024, "0")] }),
      );
    const result = compareNetWorth(point("2025-06-01"), point("2026-03-07"));
    expect(result.to).toMatchObject({
      snapshotDate: null,
      portfolioTotal: null,
      cash: 30_000,
      netWorth: null,
    });
    expect(result.absoluteChange).toBeNull();
    expect(result.percentChange).toBeNull();
    expect(result.categories[0]).toEqual({
      label: "Investments",
      from: null,
      to: null,
      delta: null,
    });
    expect(result.portfolioBreakdown).toEqual([]);
  });

  it("gives the change, its share, and each category's and tax type's", () => {
    const yearEnds = [yearEnd(2024, "0")];
    const result = compareNetWorth(
      comparisonPoint("2025-06-01", snapshot, inputs({ yearEnds })),
      comparisonPoint(
        "2026-03-07",
        { ...snapshot, total: 120_000, byTaxType: { taxFree: 120_000 } },
        inputs({ yearEnds }),
      ),
    );
    // 113,000 then; 120,000 + 30,000 + 9,000 − 4,000 = 155,000 today
    expect(result.absoluteChange).toBe(42_000);
    expect(result.percentChange).toBeCloseTo(42 / 113, 10);
    const deltas = result.categories.map((c) => [c.label, c.delta]);
    expect(deltas).toEqual([
      ["Investments", 20_000],
      ["Home Value", 0],
      ["Cash", 20_000],
      ["Other Assets", 4_000],
      ["Mortgage", 0],
      ["Other Liabilities", -2_000],
    ]);
    // toEqual tells -0 from 0: a $0 mortgage must not read "-$0.00".
    expect(result.categories[4]).toEqual({
      label: "Mortgage",
      from: 0,
      to: 0,
      delta: 0,
    });
    expect(result.portfolioBreakdown).toEqual([
      { label: "preTax", from: 100_000, to: 0, delta: -100_000 },
      { label: "taxFree", from: 0, to: 120_000, delta: 120_000 },
    ]);
  });
});
