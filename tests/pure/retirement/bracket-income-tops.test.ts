/** The income each tax bracket ends at. Expected values from Rev. Proc. 2025-32 (tax year 2026): the
 *  bracket's top taxable income plus the standard deduction. */
import { describe, it, expect } from "vitest";
import { bracketIncomeTops } from "@/lib/pure/retirement/bracket-income-tops";
import {
  shippedLimits,
  shippedTaxTables,
  taxDataWithholding,
} from "../../helpers/tax-data";

/** The plan's tables for one stored year and filing status. */
const tables = (year: number, status: "MFJ" | "Single" | "HOH") => ({
  ...shippedTaxTables(year),
  taxBrackets: taxDataWithholding().find(
    (t) =>
      t.taxYear === year && t.filingStatus === status && t.w4Checkbox === false,
  )!.brackets,
  standardDeduction:
    shippedLimits(year)[`standard_deduction_${status.toLowerCase()}`]!,
  taxDataYear: year,
});
const rates = {
  traditionalFallbackRate: 0.22,
  roth: 0,
  brokerage: 0.15,
  rothBracketOverlay: true,
};

describe("bracketIncomeTops", () => {
  it.each([
    // 24,800, 100,800, 211,400, 403,550, 512,450 and 768,700, plus 32,200.
    ["MFJ", [57000, 133000, 243600, 435750, 544650, 800900]],
    // 12,400, 50,400, 105,700, 201,775, 256,225 and 640,600, plus 16,100.
    ["Single", [28500, 66500, 121800, 217875, 272325, 656700]],
  ] as const)("a %s plan's own tops in 2026", (status, incomes) => {
    const found = bracketIncomeTops(
      { ...rates, ...tables(2026, status) },
      2026,
    )!;
    expect(found.year).toBe(2026);
    expect(found.tops.map((t) => t.rate)).toEqual([
      0.1, 0.12, 0.22, 0.24, 0.32, 0.35,
    ]);
    found.tops.forEach((top, i) => {
      // The withholding tables round each threshold to $25.
      expect(Math.abs(top.income - incomes[i]!)).toBeLessThanOrEqual(25);
    });
  });

  it("reads the year's own tables, not the newest's", () => {
    const taxRates = {
      ...rates,
      ...tables(2027, "MFJ"),
      earlierTaxYears: [tables(2026, "MFJ")],
    };
    const own = bracketIncomeTops({ ...rates, ...tables(2026, "MFJ") }, 2026);
    expect(bracketIncomeTops(taxRates, 2026)).toEqual(own);
    expect(bracketIncomeTops(taxRates, 2027)!.year).toBe(2027);
  });

  it("is null with no brackets", () => {
    expect(
      bracketIncomeTops({ ...rates, ...shippedTaxTables() }, 2026),
    ).toBeNull();
  });
});
