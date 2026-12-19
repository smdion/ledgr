/**
 * Net worth at two dates (lib/pure/net-worth/comparison.ts), on an invented
 * household. Each expected figure is added by hand.
 */
import { describe, expect, it } from "vitest";
import { compareNetWorth } from "@/lib/pure/net-worth/comparison";

const from = {
  date: "2025-06-01",
  snapshotDate: "2025-06-01",
  portfolioTotal: 100_000,
  portfolioByTaxType: { preTax: 100_000 },
  homeValue: 0,
  cash: 10_000,
  otherAssets: 5_000,
  mortgageBalance: 0,
  otherLiabilities: 2_000,
  netWorth: 113_000,
};

describe("compareNetWorth", () => {
  it("gives the change, its share, and each category's and tax type's", () => {
    const result = compareNetWorth(from, {
      ...from,
      date: "2026-03-07",
      portfolioTotal: 120_000,
      portfolioByTaxType: { taxFree: 120_000 },
      cash: 30_000,
      otherAssets: 9_000,
      otherLiabilities: 4_000,
      netWorth: 155_000,
    });
    expect(result.absoluteChange).toBe(42_000);
    expect(result.percentChange).toBeCloseTo(42 / 113, 10);
    const deltas = result.categories.map((c) => [c.label, c.delta]);
    expect(deltas).toEqual([
      ["Investment Portfolio", 20_000],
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
