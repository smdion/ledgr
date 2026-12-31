/** First-year rate: the first retirement year's draw a year over the balance carried in. */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionResult } from "@/lib/pure/engine/types";
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";
import { makeInput } from "../engine/engine-snapshot-helpers";

/** The rate over these rows, on a plan that opens with `opening`. */
const rateOf = (rows: object[], opening = 0) =>
  yearOneRate({
    projectionByYear: rows as ProjectionResult["projectionByYear"],
    openingRetirementBalance: opening,
  });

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
    expect(rateOf([accum, first])).toBeCloseTo(0.04, 10);
  });
  it("takes a withdrawal-sized year's amount as the draw, Social Security on top", () => {
    // $50,000 (5% of $1,000,000) withdrawn; the $20,000 of Social Security isn't part of it.
    const sized = {
      ...first,
      projectedExpenses: 50_000,
      withdrawalSized: true,
    };
    expect(rateOf([accum, sized])).toBeCloseTo(0.05, 10);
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
    expect(rateOf([accum, part])).toBeCloseTo(0.04, 10);
    // A withdrawal-sized part year: $25,000 is half of a 5% year.
    const sized = { ...part, projectedExpenses: 25_000, withdrawalSized: true };
    expect(rateOf([accum, sized])).toBeCloseTo(0.05, 10);
  });
  it("is null while Social Security covers it, or with no balance", () => {
    expect(rateOf([accum, { ...first, ssIncome: 60_000 }])).toBeNull();
    expect(rateOf([first], 0)).toBeNull();
  });

  describe("a plan that starts already retired", () => {
    // Retired in 2022, no Social Security yet: $50,000 a year from $1,000,000 is 5.0%.
    const retired = (asOfDate: Date, brokerage = {}) =>
      calculateProjection(
        makeInput({
          asOfDate,
          currentAge: 60,
          withdrawalsStartYear: 2022,
          annualExpenses: 50_000,
          decumulationAnnualExpenses: 50_000,
          socialSecurityAnnual: 0,
          startingBalances: {
            preTax: 700_000,
            taxFree: 300_000,
            afterTax: 0,
            afterTaxBasis: 0,
            hsa: 0,
          },
          startingAccountBalances: {
            "401k": {
              structure: "roth_traditional",
              traditional: 700_000,
              roth: 300_000,
            },
            "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
            ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
            hsa: { structure: "single_bucket", balance: 0 },
            brokerage: { structure: "basis_tracking", balance: 0, basis: 0 },
          },
          ...brokerage,
        }),
      );

    it("reads its first year over the money it opens with, a part year as a whole one", () => {
      for (const asOf of ["2025-01-01T12:00:00", "2025-03-07T12:00:00"]) {
        const run = retired(new Date(asOf));
        expect(run.openingRetirementBalance).toBe(1_000_000);
        expect(yearOneRate(run)).toBeCloseTo(0.05, 6);
      }
    });

    it("reads the next year when this one has no spending left (late December)", () => {
      const run = retired(new Date("2025-12-27T12:00:00"));
      const [opening, next] = run.projectionByYear;
      expect(opening).toMatchObject({ proRateFraction: 0 });
      const spent = next!.phase === "decumulation" && next!.projectedExpenses;
      expect(yearOneRate(run)).toBeCloseTo(
        Number(spent) / opening!.retirementBalance,
        10,
      );
    });
  });
});
