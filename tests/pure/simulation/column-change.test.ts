import { describe, it, expect } from "vitest";
import { computeColumnChange } from "@/lib/pure/simulation/column-change";

describe("computeColumnChange", () => {
  const identityDeflate = (v: number) => v;

  it("computes displayChange as contrib + growth when there is no prior year", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 10000,
      year: 2026,
      prev: null,
      splitContribution: 1000,
      splitGrowth: 500,
      splitWithdrawal: 0,
    });
    expect(result.displayChange).toBe(1500);
    expect(result.displayContribution).toBe(1000);
    expect(result.displayGrowth).toBe(500);
    expect(result.boyBalance).toBe(8500);
  });

  it("computes displayChange as the balance delta when there is a prior year", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 12000,
      year: 2027,
      prev: { balance: 10000, year: 2026 },
      splitContribution: 1500,
      splitGrowth: 500,
      splitWithdrawal: 0,
    });
    expect(result.displayChange).toBe(2000);
    expect(result.boyBalance).toBe(10000);
  });

  it("takes money out of a year with no prior year, as a retirement year draws it", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 10000,
      year: 2040,
      prev: null,
      splitContribution: 0,
      splitGrowth: 600,
      splitWithdrawal: 2000,
    });
    expect(result.displayChange).toBe(-1400);
    expect(result.displayWithdrawal).toBe(2000);
    expect(result.boyBalance).toBe(11400);
  });

  it("deflates a year's close by the date it closes, and with no year before, its start as the year's flows", () => {
    const deflate = (v: number, year: number, at?: "end") =>
      v / Math.pow(1.03, year - 2026 + (at === "end" ? 1 : 0));
    const [balance, growth, withdrawal, year] = [
      98765.43, 4321.09, 12345.67, 2041,
    ];
    const result = computeColumnChange({
      deflate,
      balance,
      year,
      prev: null,
      splitContribution: 0,
      splitGrowth: growth,
      splitWithdrawal: withdrawal,
    });
    const start = deflate(balance - growth + withdrawal, year);
    expect(result.boyBalance).toBe(start);
    expect(result.displayChange).toBe(deflate(balance, year, "end") - start);
  });
});
