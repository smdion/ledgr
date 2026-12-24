/**
 * The tax a sale's gains add to a working year: long-term gains stacked on the year's income
 * (IRC § 1(h), Schedule D Tax Worksheet) plus the NIIT they add (IRC § 1411, 3.8% of the lesser of
 * the gains and MAGI over $250,000 MFJ, $200,000 single). Worked by hand on the 2026 tax data
 * (standard deduction $32,200 MFJ, $16,100 single; 0% to $98,900 MFJ, $49,450 single). Invented
 * households; no ordinary brackets, so the stacked gains tax stands.
 */
import { describe, expect, it } from "vitest";
import { withSaleGains, yearGainsTax } from "@/lib/pure/engine/year-gains-tax";
import { saleForNet, sellAtCost } from "@/lib/pure/engine/brokerage-basis";
import { shippedTaxTables } from "../../helpers/tax-data";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

const DEDUCTION = { MFJ: 32_200, Single: 16_100 } as const;

function year(
  filingStatus: "MFJ" | "Single" | null,
  wages: number,
  gainsSoFar = 0,
) {
  return {
    income: {
      wages,
      traditionalDraws: 0,
      rothConversions: 0,
      rothTaxableGrowth: 0,
      realizedGains: gainsSoFar,
      socialSecurity: { gross: 0, taxable: 0 },
    },
    filingStatus: filingStatus satisfies ReturnFilingStatus | null,
    taxRates: {
      brokerage: 0.15,
      ltcgBrackets: shippedTaxTables(2026).ltcgBrackets,
      standardDeduction: filingStatus ? DEDUCTION[filingStatus] : undefined,
    },
  };
}

describe("yearGainsTax: a working year's gains at that year's rate", () => {
  it("MFJ, $260,000 wages, $5,000 of gains: 15% and the NIIT, $940", () => {
    // 15% × 5,000 = 750; MAGI 265,000 is 15,000 over 250,000, so 3.8% × 5,000 = 190.
    expect(yearGainsTax(year("MFJ", 260_000), 5_000)).toBeCloseTo(940, 2);
  });

  it("a $10,000 sale half gain nets $9,060; a $10,000 goal sells $11,037.52", () => {
    const y = year("MFJ", 260_000);
    const tax = yearGainsTax(y, sellAtCost(10_000, 0.5).gainsPortion);
    expect(10_000 - tax).toBeCloseTo(9_060, 2);
    // Gain 5,518.76: 15% is 827.814, the NIIT 209.71; the tax rounds once to 1,037.52, so the
    // sale nets exactly 10,000.00, the least sale in cents that nets the goal.
    const sale = saleForNet(10_000, 0.5, (g) => yearGainsTax(y, g));
    expect(sale).toBeCloseTo(11_037.52, 2);
    const net = (s: number) =>
      s - yearGainsTax(y, sellAtCost(s, 0.5).gainsPortion);
    expect(net(sale)).toBeGreaterThanOrEqual(10_000);
    expect(net(sale - 0.01)).toBeLessThan(10_000);
  });

  it("MFJ, $200,000 wages: 15% and no NIIT under $250,000, $750", () => {
    expect(yearGainsTax(year("MFJ", 200_000), 5_000)).toBeCloseTo(750, 2);
  });

  it("MFJ, $248,000 wages: the NIIT on the $3,000 over the threshold, $864", () => {
    // 750 + 3.8% × (253,000 − 250,000) = 750 + 114.
    expect(yearGainsTax(year("MFJ", 248_000), 5_000)).toBeCloseTo(864, 2);
  });

  it("stacks on the year's gains so far: MFJ $248,000 with $3,000 sold, the next $5,000 adds $940", () => {
    // NIIT 3.8% × min(8,000, 6,000) − 3.8% × min(3,000, 1,000) = 228 − 38 = 190; gains 15%.
    expect(yearGainsTax(year("MFJ", 248_000, 3_000), 5_000)).toBeCloseTo(
      940,
      2,
    );
  });

  it("single, $40,000 wages: inside the 0% bracket, $0", () => {
    // 40,000 − 16,100 = 23,900; + 5,000 = 28,900, under 49,450.
    expect(yearGainsTax(year("Single", 40_000), 5_000)).toBe(0);
  });

  it("single, $60,000 wages: $10,000 of gains crosses into 15%, $667.50", () => {
    // 60,000 − 16,100 = 43,900: 5,550 at 0%, 4,450 at 15%.
    expect(yearGainsTax(year("Single", 60_000), 10_000)).toBeCloseTo(667.5, 2);
  });

  it("single, $210,000 wages: 15% and the NIIT over $200,000, $940", () => {
    expect(yearGainsTax(year("Single", 210_000), 5_000)).toBeCloseTo(940, 2);
  });

  it("no wages: gains inside the deduction and the 0% bracket owe nothing", () => {
    expect(yearGainsTax(year("MFJ", 0), 50_000)).toBe(0);
  });

  it("no filing status: the flat brokerage rate", () => {
    expect(yearGainsTax(year(null, 260_000), 5_000)).toBeCloseTo(750, 2);
  });

  /** The 2026 ordinary brackets' first two bands (Rev. Proc. 2025-32): 10%, then 12%. */
  const BANDS = { MFJ: 24_800, Single: 12_400 } as const;

  /** A year of traditional draws and Social Security (`taxable` of `gross`), priced on the
   *  ordinary brackets too. */
  function retired(
    filingStatus: "MFJ" | "Single",
    draws: number,
    socialSecurity: { gross: number; taxable: number },
  ) {
    const y = year(filingStatus, 0);
    const top = BANDS[filingStatus];
    const taxBrackets = [
      { threshold: 0, baseWithholding: 0, rate: 0.1 },
      { threshold: top, baseWithholding: top / 10, rate: 0.12 },
    ];
    return {
      ...y,
      income: {
        ...y.income,
        traditionalDraws: draws,
        socialSecurity,
      },
      taxRates: { ...y.taxRates, taxBrackets },
    };
  }

  it("MFJ, $30,000 drawn and $40,000 of Social Security: $10,000 of gains cost $850", () => {
    // Pub 915: provisional income 30,000 + 20,000 = 50,000 → taxable 0.85 × 6,000 + 6,000 =
    // 11,100; with the gains 60,000 → 0.85 × 16,000 + 6,000 = 19,600, so 8,500 more is taxed.
    // Ordinary taxable 41,100 − 32,200 = 8,900 → 49,600 − 32,200 = 17,400, all at 10%: 850.
    // The gains stack to 27,400, inside the 0% bracket; MAGI is under the NIIT threshold.
    const y = retired("MFJ", 30_000, { gross: 40_000, taxable: 11_100 });
    expect(yearGainsTax(y, 10_000)).toBeCloseTo(850, 2);
    // The year's record holds the gains and the Social Security they made taxable.
    expect(withSaleGains(y, 10_000)).toMatchObject({
      realizedGains: 10_000,
      socialSecurity: { gross: 40_000, taxable: 19_600 },
    });
  });

  it("single, $20,000 drawn and $24,000 of Social Security: $5,000 of gains cost $355", () => {
    // Provisional income 20,000 + 12,000 = 32,000 → taxable 0.5 × 7,000 = 3,500; with the gains
    // 37,000 → 0.85 × 3,000 + 4,500 = 7,050, so 3,550 more is taxed. Ordinary taxable
    // 23,500 − 16,100 = 7,400 → 27,050 − 16,100 = 10,950, all at 10%: 355. The gains stay at 0%.
    const y = retired("Single", 20_000, { gross: 24_000, taxable: 3_500 });
    expect(yearGainsTax(y, 5_000)).toBeCloseTo(355, 2);
  });

  it("no gains, no tax", () => {
    expect(yearGainsTax(year("MFJ", 260_000), 0)).toBe(0);
  });
});
