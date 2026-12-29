import { describe, it, expect } from "vitest";
import { yearMagi, type YearIncome } from "@/lib/pure/tax/year-income";

/** An invented retiree year: every stream set, so each one shows in a sum. */
const income: YearIncome = {
  traditionalDraws: 30_000,
  rothConversions: 5_000,
  rothTaxableGrowth: 1_000,
  wages: 0,
  realizedGains: 2_000,
  socialSecurity: { gross: 24_000, taxable: 12_000 },
};

describe("yearMagi", () => {
  it("is cent-exact: streams whose float sum is 84599.99999999999 read 84600", () => {
    // In this function's term order the streams below carry a float's last
    // bit under 84,600; a tier's edge needs the cent.
    const edge: YearIncome = {
      traditionalDraws: 15_821.05,
      rothConversions: 46_201.95,
      rothTaxableGrowth: 3_097.57,
      wages: 0,
      realizedGains: 7_842.51,
      socialSecurity: { gross: 11_636.92, taxable: 11_636.92 },
    };
    expect(yearMagi(edge)).toBe(84_600);
  });

  it("adds only the taxable share of Social Security", () => {
    expect(yearMagi(income)).toBe(30_000 + 5_000 + 1_000 + 2_000 + 12_000);
  });

  it("counts W-2 wages: AGI starts from them", () => {
    expect(yearMagi({ ...income, wages: 90_000 })).toBe(
      yearMagi(income) + 90_000,
    );
  });

  it("counts non-qualified Roth growth like any other ordinary income", () => {
    expect(yearMagi(income)).toBe(
      yearMagi({ ...income, rothTaxableGrowth: 0 }) + 1_000,
    );
  });
});
