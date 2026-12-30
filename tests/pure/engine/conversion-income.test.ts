import { describe, it, expect } from "vitest";
import {
  conversionIncome,
  largestConversion,
} from "@/lib/pure/engine/conversion-income";

const traditional20k = {
  totalTraditionalWithdrawal: 20_000,
  rothTaxableGrowth: 0,
  brokerageGainsPortion: 0,
};

/** MFJ, $40,000 of benefits, $20,000 of Traditional draws: provisional
 *  income 40,000, taxable 4,000 (Pub 915 Worksheet 1; tiers 32,000/44,000). */
const mfj = conversionIncome({
  socialSecurity: { gross: 40_000, taxable: 4_000 },
  wages: 0,
  ...traditional20k,
  filingStatus: "MFJ",
});

describe("conversionIncome", () => {
  it("a conversion makes more of the benefits taxable: 20,000 adds 15,600 of them", () => {
    // Provisional 60,000: 6,000 + 85% × 16,000 = 19,600 taxable.
    expect(mfj.taxableSS(20_000)).toBe(19_600);
    expect(mfj.added(20_000)).toBe(35_600);
    expect(mfj.taxableSS(0)).toBe(4_000);
  });

  it("the largest whole-dollar conversion within an income: 35,600 holds 20,000", () => {
    // Past provisional 44,000 each dollar adds 1.85, so 20,001 adds 35,601.85.
    expect(mfj.within(35_600, 500_000)).toBe(20_000);
    expect(mfj.within(35_601.84, 500_000)).toBe(20_000);
    expect(mfj.within(35_601.85, 500_000)).toBe(20_001);
    expect(mfj.within(0, 500_000)).toBe(0);
    expect(mfj.within(-5, 500_000)).toBe(0);
  });

  it("converts all the Traditional money there is, cents too, when it fits", () => {
    expect(mfj.within(35_600, 12_345.67)).toBe(12_345.67);
    expect(mfj.within(Infinity, 500_000.5)).toBe(500_000.5);
  });

  it("largestConversion: all of the top, else the most whole dollars under it, 0 when none fits", () => {
    // 4² = 16 fits under 20; 5² = 25 doesn't.
    const squareUnder20 = (a: number) => a * a <= 20;
    expect(largestConversion(10.5, squareUnder20)).toBe(4);
    expect(largestConversion(4.25, squareUnder20)).toBe(4.25);
    expect(largestConversion(4.75, squareUnder20)).toBe(4);
    expect(largestConversion(10, () => false)).toBe(0);
    expect(largestConversion(0, () => true)).toBe(0);
    expect(largestConversion(-3, () => true)).toBe(0);
  });

  it("largestConversion: ends within 55 tries whatever the top", () => {
    for (const upTo of [0.4, 1, 1e6, 1e15, Number.MAX_VALUE, Infinity])
      for (const limit of [-1, 0, 0.5, 1, 41_389, 5e14, 1e300]) {
        let tries = 0;
        const largest = largestConversion(upTo, (c) => {
          tries++;
          return c <= limit;
        });
        expect(tries, `${upTo} under ${limit}`).toBeLessThanOrEqual(55);
        expect(largest).toBeLessThanOrEqual(Math.max(0, limit));
      }
    expect(largestConversion(Infinity, (c) => c <= 41_389.7)).toBe(41_389);
    expect(largestConversion(-Infinity, () => true)).toBe(0);
    expect(largestConversion(NaN, () => false)).toBe(0);
  });

  it("past the 85% cap a conversion adds only itself", () => {
    // 85% × 40,000 = 34,000 is reached at provisional 44,000 + 28,000 / 0.85.
    expect(mfj.added(200_000)).toBe(200_000 + 30_000);
    expect(mfj.within(230_000, 500_000)).toBe(200_000);
  });

  it("with a filing status every share is the rule's, whatever share it was handed", () => {
    const handedTooMuch = conversionIncome({
      socialSecurity: { gross: 40_000, taxable: 40_000 },
      wages: 0,
      ...traditional20k,
      filingStatus: "MFJ",
    });
    expect(handedTooMuch.taxableSS(0)).toBe(4_000);
    expect(handedTooMuch.taxableSS(200_000)).toBe(34_000);
  });

  it("with no benefits or no filing status the priced share stands", () => {
    for (const year of [
      {
        socialSecurity: { gross: 0, taxable: 0 },
        filingStatus: "MFJ" as const,
      },
      {
        socialSecurity: { gross: 40_000, taxable: 4_000 },
        filingStatus: null,
      },
    ]) {
      const income = conversionIncome({
        ...year,
        wages: 0,
        ...traditional20k,
      });
      expect(income.added(12_345.67)).toBe(12_345.67);
      expect(income.within(12_345.67, 500_000)).toBe(12_345);
      expect(income.taxableSS(50_000)).toBe(year.socialSecurity.taxable);
    }
  });
});
