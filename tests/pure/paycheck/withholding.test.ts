import { describe, it, expect } from "vitest";
import {
  buildBracketInput,
  type WithholdingTableRow,
} from "@/lib/pure/paycheck/withholding";

// Invented tables: thresholds chosen so each figure is easy to work by hand.
const standard: WithholdingTableRow = {
  taxYear: 2030,
  filingStatus: "MFJ",
  w4Checkbox: false,
  brackets: [
    { threshold: 0, rate: 0 },
    { threshold: 20_000, rate: 0.1 },
    { threshold: 60_000, rate: 0.2 },
  ],
};
const checkbox: WithholdingTableRow = {
  taxYear: 2030,
  filingStatus: "MFJ",
  w4Checkbox: true,
  brackets: [
    { threshold: 0, rate: 0 },
    { threshold: 16_000, rate: 0.1 },
  ],
};
const limits = new Map<string, number>([
  ["standard_deduction_mfj", 34_000],
  ["ss_wage_base", 200_000],
  ["fica_ss_rate", 0.062],
  ["fica_medicare_rate", 0.0145],
  ["fica_medicare_surtax_rate", 0.009],
  ["fica_medicare_surtax_threshold", 250_000],
]);

describe("buildBracketInput", () => {
  it("chains each threshold to the next as min and max, the top one open", () => {
    expect(buildBracketInput(standard, limits).brackets).toEqual([
      { min: 0, max: 20_000, rate: 0 },
      { min: 20_000, max: 60_000, rate: 0.1 },
      { min: 60_000, max: null, rate: 0.2 },
    ]);
  });

  it("line 1g is the figure Worksheet 1A prints, not one read off the tables", () => {
    // Pub 15-T Worksheet 1A line 1g: $12,900 MFJ. The tables' thresholds
    // and the return's 34,000 don't enter it.
    const input = buildBracketInput(standard, limits);
    expect(input.w4Adjustment).toBe(12_900);
    expect(input.standardDeduction).toBe(34_000);
  });

  it("HOH line 1g stays $8,600 when the 2(c) table's threshold rounds up", () => {
    // A final 15-T rounds half the deduction (24,925 / 2 = 12,462.50) up
    // to 12,463. Twice that is 24,926, but line 1g is still 8,600.
    const hoh = (w4Checkbox: boolean, threshold: number) => ({
      taxYear: 2030,
      filingStatus: "HOH" as const,
      w4Checkbox,
      brackets: [
        { threshold: 0, rate: 0 },
        { threshold, rate: 0.1 },
      ],
    });
    const hohLimits = new Map(limits).set("standard_deduction_hoh", 24_925);
    expect(buildBracketInput(hoh(false, 16_325), hohLimits).w4Adjustment).toBe(
      8_600,
    );
    expect(buildBracketInput(hoh(true, 12_463), hohLimits).w4Adjustment).toBe(
      0,
    );
  });

  it("a 2(c) table takes no line 1g adjustment", () => {
    expect(buildBracketInput(checkbox, limits).w4Adjustment).toBe(0);
  });

  it("reads FICA from the limits", () => {
    const input = buildBracketInput(standard, limits);
    expect(input).toMatchObject({
      filingStatus: "MFJ",
      w4Checkbox: false,
      socialSecurityWageBase: 200_000,
      socialSecurityRate: 0.062,
      medicareRate: 0.0145,
      medicareAdditionalRate: 0.009,
      medicareAdditionalThreshold: 250_000,
    });
  });
});
