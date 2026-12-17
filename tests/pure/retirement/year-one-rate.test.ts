/** First-year rate: the first retirement year's draw a year over the balance carried in. */
import { describe, it, expect } from "vitest";
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";

describe("yearOneRate", () => {
  const accum = {
    phase: "accumulation" as const,
    retirementBalance: 1_000_000,
  };
  const first = {
    phase: "decumulation" as const,
    retirementBalance: 950_000,
    projectedExpenses: 60_000,
    ssIncome: 20_000,
    withdrawalSized: false,
    proRateFraction: null,
  };
  it("is the first draw (spending less Social Security) over the balance carried in", () => {
    expect(yearOneRate([accum, first])).toBeCloseTo(0.04, 10);
  });
  it("takes a withdrawal-sized year's amount as the draw, Social Security on top", () => {
    // $50,000 (5% of $1,000,000) withdrawn; the $20,000 of Social Security isn't part of it.
    const sized = {
      ...first,
      projectedExpenses: 50_000,
      withdrawalSized: true,
    };
    expect(yearOneRate([accum, sized])).toBeCloseTo(0.05, 10);
  });
  it("reads a part first year's draw as a year's rate", () => {
    // Retired half the year: $30,000 of spending less $10,000 of Social Security is
    // $20,000, half a year's $40,000, so 4% of $1,000,000.
    const part = {
      ...first,
      projectedExpenses: 30_000,
      ssIncome: 10_000,
      proRateFraction: 0.5,
    };
    expect(yearOneRate([accum, part])).toBeCloseTo(0.04, 10);
    // A withdrawal-sized part year: $25,000 is half of a 5% year.
    const sized = { ...part, projectedExpenses: 25_000, withdrawalSized: true };
    expect(yearOneRate([accum, sized])).toBeCloseTo(0.05, 10);
  });
  it("is null while Social Security covers it, or already retired", () => {
    expect(yearOneRate([accum, { ...first, ssIncome: 60_000 }])).toBeNull();
    expect(yearOneRate([first])).toBeNull();
  });
});
