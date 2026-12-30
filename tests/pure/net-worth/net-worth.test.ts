import { describe, it, expect } from "vitest";
import {
  calculateNetWorth,
  netWorthLocation,
  netWorthOf,
  wealthFormulaIncome,
} from "@/lib/pure/net-worth/net-worth";
import type { NetWorthInput } from "@/lib/pure/net-worth/net-worth.types";
import { AS_OF_DATE } from "../fixtures";

describe("netWorthOf", () => {
  it("is what is owned less what is owed", () => {
    expect(
      netWorthOf({
        portfolioTotal: 210000,
        cash: 24000,
        houseValue: 400000,
        otherAssets: 12000,
        mortgageBalance: 180000,
        otherLiabilities: 3500,
      }),
    ).toBe(462500);
  });
});

describe("netWorthLocation", () => {
  const household = {
    portfolioTotal: 618000,
    cash: 40000,
    houseValue: 680000,
    otherAssets: 0,
    mortgageBalance: 456396.14,
    otherLiabilities: 0,
  };
  const sum = (at: ReturnType<typeof netWorthLocation>) =>
    at.investments + at.homeEquity + at.cash + at.otherAssets + at.otherDebts;

  it.each([
    ["a mortgage, market value", household, 223603.86, 881603.86],
    [
      "a mortgage, cost basis",
      { ...household, houseValue: 600000 },
      143603.86,
      801603.86,
    ],
    [
      "other debts",
      { ...household, otherAssets: 5000, otherLiabilities: 8000 },
      223603.86,
      878603.86,
    ],
    [
      "a home worth less than its mortgage",
      { ...household, houseValue: 400000 },
      -56396.14,
      601603.86,
    ],
    ["cash below zero", { ...household, cash: -500 }, 223603.86, 841103.86],
    [
      "no house",
      { ...household, houseValue: 0, mortgageBalance: 0 },
      0,
      658000,
    ],
    [
      "more owed than owned",
      {
        ...household,
        portfolioTotal: 1000,
        cash: 0,
        houseValue: 0,
        mortgageBalance: 0,
        otherLiabilities: 5000,
      },
      0,
      -4000,
    ],
  ])("%s: the parts add up to net worth", (_name, row, equity, netWorth) => {
    const at = netWorthLocation(row);
    expect(at.homeEquity).toBeCloseTo(equity, 2);
    expect(at.netWorth).toBeCloseTo(netWorth, 2);
    expect(sum(at)).toBeCloseTo(netWorth, 2);
    expect(at.otherDebts).toBe(0 - row.otherLiabilities);
  });
});

describe("calculateNetWorth", () => {
  const input: NetWorthInput = {
    portfolioTotal: 650000,
    cash: 5000,
    homeValueEstimated: 550000,
    homeValueConservative: 425000,
    otherAssets: 15000,
    mortgageBalance: 260000,
    otherLiabilities: 0,
    averageAge: 35, // average of all people
    effectiveIncome: 230000, // combinedAgi (optionally averaged)
    lifetimeEarnings: 1700000, // cumulative AGI
    annualExpenses: 84000, // ~$7,000/month
    fiRate: 0.04,
    asOfDate: AS_OF_DATE,
    fiSpending: { mode: "todays_budget" },
  };

  it("computes net worth (market) using estimated home value", () => {
    const result = calculateNetWorth(input);
    // 650000 + 5000 + 550000 + 15000 - 260000 - 0 = 960000
    expect(result.netWorthMarket).toBe(960000);
    expect(result.netWorth).toBe(960000); // alias
  });

  it("computes net worth (cost basis) using purchase + improvements", () => {
    const result = calculateNetWorth(input);
    // 650000 + 5000 + 425000 + 15000 - 260000 - 0 = 835000
    expect(result.netWorthCostBasis).toBe(835000);
  });

  it("computes wealth score as net worth / lifetime earnings", () => {
    const result = calculateNetWorth(input);
    // 960000 / 1700000 ≈ 0.565
    expect(result.wealthScoreMarket).toBeCloseTo(0.565, 2);
  });

  it("computes AAW score using Money Guy formula (no x2)", () => {
    const result = calculateNetWorth(input);
    // Expected NW = (35 × 230000) / (10 + max(0, 40-35))
    // = 8050000 / 15 = 536666.67
    // AAW = 960000 / 536666.67 ≈ 1.789
    expect(result.aawScoreMarket).toBeCloseTo(1.789, 1);
  });

  it("computes FI progress from portfolio + cash only", () => {
    const result = calculateNetWorth(input);
    // FI target = $84,000 / 0.04 = $2,100,000
    expect(result.fiTarget).toBe(2100000);
    // FI progress = (650000 + 5000) / 2100000 ≈ 0.3119
    expect(result.fiProgress).toBeCloseTo(0.312, 2);
  });

  describe("age 40+ adjustment", () => {
    it("uses denominator of 10 for age 40+ in AAW", () => {
      const older = { ...input, averageAge: 45 };
      const result = calculateNetWorth(older);
      // Expected NW = (45 × 230000) / 10 = 1,035,000
      // AAW = 960000 / 1035000 ≈ 0.928
      expect(result.aawScoreMarket).toBeCloseTo(0.928, 2);
    });
  });

  describe("edge cases", () => {
    it("gives a retiree with no pay no score, never 0", () => {
      const retired = {
        ...input,
        portfolioTotal: 1290000,
        averageAge: 67,
        effectiveIncome: 0,
      };
      const result = calculateNetWorth(retired);
      expect(result.aawScoreMarket).toBeNull();
      expect(result.aawScoreCostBasis).toBeNull();
      // The years they worked still count toward lifetime earnings.
      expect(result.wealthScoreMarket).toBeCloseTo(1600000 / 1700000, 6);
      const noPayOnRecord = calculateNetWorth({
        ...retired,
        lifetimeEarnings: 0,
      });
      expect(noPayOnRecord.wealthScoreMarket).toBeNull();
      expect(noPayOnRecord.wealthScoreCostBasis).toBeNull();
    });

    it("handles zero expenses without error", () => {
      const result = calculateNetWorth({ ...input, annualExpenses: 0 });
      expect(result.fiTarget).toBe(0);
      expect(result.fiProgress).toBe(0);
    });

    it("handles a zero FI rate without error", () => {
      const result = calculateNetWorth({ ...input, fiRate: 0 });
      expect(result.fiTarget).toBe(0);
    });
  });
});

describe("wealthFormulaIncome", () => {
  it("uses gross pretax income, not AGI", () => {
    expect(
      wealthFormulaIncome({ grossIncome: 200000, combinedAgi: 160000 }),
    ).toBe(200000);
  });

  it("falls back to AGI only where gross wasn't recorded", () => {
    expect(wealthFormulaIncome({ grossIncome: 0, combinedAgi: 160000 })).toBe(
      160000,
    );
    expect(wealthFormulaIncome({ grossIncome: 0, combinedAgi: null })).toBe(0);
  });

  it("an unknown gross income reads as the entered AGI, else as unknown", () => {
    const grossIncome = null;
    expect(wealthFormulaIncome({ grossIncome, combinedAgi: 160000 })).toBe(
      160000,
    );
    expect(wealthFormulaIncome({ grossIncome, combinedAgi: null })).toBeNull();
  });
});
