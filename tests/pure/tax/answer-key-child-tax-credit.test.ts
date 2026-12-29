/**
 * Answer key, the child tax credit: worked by hand from the law on invented households.
 *
 * IRC 24(h)(2): $2,200 a child in 2025 and 2026 (Rev. Proc. 2025-32 § 4.05), $2,300 in 2027 (Rev.
 * Proc. 2026-35 § 3.05). IRC 24(c)(1): a child who hasn't reached 17 by the end of the year. IRC
 * 24(b)(1) and (h)(3): less $50 for each $1,000, or fraction of it, of income over $400,000 on a
 * joint return and $200,000 on any other.
 */
import { describe, expect, it } from "vitest";
import {
  childrenUnder17,
  childTaxCreditOf,
  stillUnder17Share,
} from "@/lib/pure/tax/child-tax-credit";
import { calculateHouseholdTax } from "@/lib/pure/tax/tax";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { taxDataLimits } from "../../helpers/tax-data";
import { liabilityInput } from "../fixtures/paycheck-answer-key";
import { NO_IRA, NO_ONE_65 } from "./tax-helpers";

const limitsOf = (year: number) =>
  Object.fromEntries(
    taxDataLimits()
      .filter((l) => l.taxYear === year)
      .map((l) => [l.limitType, Number(l.value)]),
  );

const credit = (
  birthYears: number[],
  filingStatus: ReturnFilingStatus,
  agi: number,
  year = 2026,
) =>
  childTaxCreditOf(birthYears, { year, filingStatus, limits: limitsOf(year) })(
    agi,
  );

describe("who counts", () => {
  it("tax/CTC-AGE [TAX-34] a child counts through the year before they turn 17", () => {
    // Born 2010: 16 at the end of 2026, 17 at the end of 2027.
    expect(credit([2010], "MFJ", 100_000, 2026)).toBe(2_200);
    expect(credit([2010], "MFJ", 100_000, 2027)).toBe(0);
  });

  it("a child counts from the year they are born", () => {
    expect(childrenUnder17([2026], 2025)).toEqual([]);
    expect(childrenUnder17([2026], 2026)).toEqual([2026]);
  });

  it("tax/CTC-YEAR [TAX-34] each year uses its own amount", () => {
    expect(credit([2014, 2017], "MFJ", 100_000, 2025)).toBe(4_400);
    expect(credit([2014, 2017], "MFJ", 100_000, 2026)).toBe(4_400);
    expect(credit([2014, 2017], "MFJ", 100_000, 2027)).toBe(4_600);
  });

  it("no children, no credit", () => {
    expect(credit([], "MFJ", 100_000)).toBe(0);
  });
});

describe("the reduction with income", () => {
  it.each([
    [400_000, 4_400],
    [400_000.01, 4_350],
    [401_000, 4_350],
    [401_000.01, 4_300],
    [487_000, 50],
    [487_000.01, 0],
    [600_000, 0],
  ])("two children, joint return, AGI %d: %d", (agi, expected) => {
    expect(credit([2014, 2017], "MFJ", agi)).toBe(expected);
  });

  it("tax/CTC-OVER [TAX-34] starts at 200,000 on every other return", () => {
    for (const status of ["Single", "HOH", "QSS"] as const) {
      expect(credit([2014], status, 200_000)).toBe(2_200);
      // 10,500 over is eleven steps of $50.
      expect(credit([2014], status, 210_500)).toBe(1_650);
    }
  });
});

describe("the share of today's children still under 17", () => {
  const share = (years: number[] | null, year: number) =>
    stillUnder17Share(years, { today: 2026, year });

  it("falls as each turns 17", () => {
    // Born 2012 and 2015: 17 in 2029 and 2032.
    expect(share([2012, 2015], 2026)).toBe(1);
    expect(share([2012, 2015], 2028)).toBe(1);
    expect(share([2012, 2015], 2029)).toBe(0.5);
    expect(share([2012, 2015], 2032)).toBe(0);
  });

  it("leaves out a child already 17 today", () => {
    expect(share([2005, 2015], 2028)).toBe(1);
  });

  it("is 0 with no children, or none entered", () => {
    expect(share([], 2026)).toBe(0);
    expect(share(null, 2026)).toBe(0);
  });
});

describe("the credit on the return", () => {
  const taxOf = (
    filingStatus: "MFJ" | "HOH",
    federalWages: number,
    birthYears: number[],
  ) => {
    const tax = calculateHouseholdTax({
      people: [{ federalWages, ficaWages: federalWages, hsaOutsidePayroll: 0 }],
      taxBrackets: liabilityInput(filingStatus),
      ageDeductions: NO_ONE_65,
      iraDeductionOn: NO_IRA,
      medicareLiabilityThreshold: 250_000,
      childTaxCreditOn: childTaxCreditOf(birthYears, {
        year: 2026,
        filingStatus,
        limits: limitsOf(2026),
      }),
    });
    return {
      before: tax.taxBeforeCredits,
      credit: tax.childTaxCredit,
      owed: tax.federalTax,
    };
  };

  it("tax/CTC-C3 [TAX-34] a couple with two children on AGI 155,800 owes 12,216", () => {
    // Taxable 155,800 − 32,200 = 123,600. 10% of 24,800 is 2,480; 12% of 76,000 is 9,120; 22% of
    // 22,800 is 5,016: 16,616. Less 2 × 2,200.
    expect(taxOf("MFJ", 155_800, [2014, 2017])).toEqual({
      before: 16_616,
      credit: 4_400,
      owed: 12_216,
    });
  });

  it("tax/HW-H2b [TAX-34] a parent of one on AGI 65,520 owes 2,410.40", () => {
    // Taxable 65,520 − 24,150 = 41,370. 1,770 on the first 17,700; 12% of 23,670 is 2,840.40.
    expect(taxOf("HOH", 65_520, [2014])).toEqual({
      before: 4_610.4,
      credit: 2_200,
      owed: 2_410.4,
    });
  });

  it("tax/CTC-FLOOR [TAX-34] stops at no tax: a parent of two on 40,000 uses 1,585 of the 4,400", () => {
    // Taxable 40,000 − 24,150 = 15,850, all at 10%.
    expect(taxOf("HOH", 40_000, [2014, 2017])).toEqual({
      before: 1_585,
      credit: 1_585,
      owed: 0,
    });
  });
});
