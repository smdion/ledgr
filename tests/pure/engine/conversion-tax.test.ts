/**
 * A conversion's tax, the tax on its own tax sale's gains in it, worked by hand. The year has
 * 50,000 of income in the test table's 12% band (tax 3,670.50) and no benefits, so 10,000
 * converted adds 1,200.
 */
import { describe, expect, it } from "vitest";
import {
  conversionTaxOf,
  type ConversionTaxTerms,
} from "@/lib/pure/engine/conversion-tax";
import { conversionIncome } from "@/lib/pure/engine/conversion-income";
import { roundToCents } from "@/lib/utils/math";
import { TEST_BRACKETS } from "../fixtures/engine-fixtures";
import { ORDINARY_TAX_ONLY } from "../fixtures/conversion-parts";

const noBenefits = conversionIncome({
  socialSecurity: { gross: 0, taxable: 0 },
  wages: 0,
  totalTraditionalWithdrawal: 50_000,
  rothTaxableGrowth: 0,
  brokerageGainsPortion: 0,
  filingStatus: "MFJ",
});

const taxOf = (
  conversion: number,
  taxTerms: ConversionTaxTerms,
  taxMultiplier = 1,
  payable?: number,
) =>
  conversionTaxOf(
    50_000,
    { taxBrackets: TEST_BRACKETS, taxMultiplier, taxTerms },
    noBenefits,
  )(conversion, payable);

/** A brokerage that is half gain, its gains taxed at 15%; `drawGains` is the tax the conversion
 *  adds to the draw's own gains. */
const halfGain = (drawGains = 0): ConversionTaxTerms => ({
  gainsTaxAdded: (_conversion, _taxableSS, saleGains) =>
    drawGains + 0.15 * saleGains,
  saleGainsOf: (sold) => roundToCents(sold * 0.5),
});

describe("a conversion's tax", () => {
  it("is the year's tax with it less the tax without it, rounded once", () => {
    expect(taxOf(10_000, ORDINARY_TAX_ONLY)).toEqual({
      tax: 1_200,
      saleGains: 0,
    });
    // 50,000.04 owes 3,670.5048 and 50,000.08 owes 3,670.5096: 0.0048 more, so 0.00 (rounding
    // each tax first reads 0.01).
    expect(
      conversionTaxOf(
        50_000.04,
        { taxBrackets: TEST_BRACKETS, taxTerms: ORDINARY_TAX_ONLY },
        noBenefits,
      )(0.04).tax,
    ).toBe(0);
  });

  it("is a sale that pays its own gain's tax too: 1,200 ÷ (1 − 7.5%)", () => {
    // Each sold dollar is 50 cents of gain, 7.5 cents of tax: 1,200 / 0.925 = 1,297.30, a gain of
    // 648.65, whose 97.30 of tax and the 1,200 are the 1,297.30.
    expect(taxOf(10_000, halfGain())).toEqual({
      tax: 1_297.3,
      saleGains: 648.65,
    });
  });

  it("sells the tax the conversion adds to the draw's gains as well", () => {
    // 1,200 + 300 = 1,500; 1,500 / 0.925 = 1,621.62, a gain of 810.81.
    expect(taxOf(10_000, halfGain(300))).toEqual({
      tax: 1_621.62,
      saleGains: 810.81,
    });
  });

  it("scales its ordinary tax by the tax multiplier", () => {
    // 1.5 × 1,200 = 1,800; 1,800 / 0.925 = 1,945.95.
    expect(taxOf(10_000, halfGain(), 1.5).tax).toBe(1_945.95);
  });

  it("where the sale's gains cross into another rate, is a little under the whole tax", () => {
    // The first 500 of gain is untaxed. Selling 1,200 (600 of gain) adds 15, 1.25 cents a dollar:
    // 1,200 / 0.9875 = 1,215.19 sold, 607.60 of gain, 16.14 of tax. The sale that pays all of it is
    // 1,125 / 0.925 = 1,216.22: 8 cents more. The gains are half of the 1,216.14 it sells.
    const crossing: ConversionTaxTerms = {
      gainsTaxAdded: (_conversion, _taxableSS, saleGains) =>
        0.15 * Math.max(0, saleGains - 500),
      saleGainsOf: (sold) => roundToCents(sold * 0.5),
    };
    expect(taxOf(10_000, crossing)).toEqual({
      tax: 1_216.14,
      saleGains: 608.07,
    });
  });

  it("is more than any brokerage holds when a sold dollar adds a dollar of tax", () => {
    const allGainTaxedAt = (rate: number): ConversionTaxTerms => ({
      gainsTaxAdded: (_conversion, _taxableSS, saleGains) => rate * saleGains,
      saleGainsOf: (sold) => sold,
    });
    // At 95 cents a dollar the sale is 1,200 / 0.05; at a dollar and past it, none is enough.
    expect(taxOf(10_000, allGainTaxedAt(0.95)).tax).toBeCloseTo(24_000, 2);
    expect(taxOf(10_000, allGainTaxedAt(1)).tax).toBe(Infinity);
    expect(taxOf(10_000, allGainTaxedAt(1.2)).tax).toBe(Infinity);
    // One already past what the brokerage holds isn't priced further.
    expect(taxOf(10_000, halfGain(), 1, 1_199.99).tax).toBe(Infinity);
    expect(taxOf(10_000, halfGain(), 1, 1_200).tax).toBe(1_297.3);
  });
});
