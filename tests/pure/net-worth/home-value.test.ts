/**
 * The home's value (CALCULATIONS HH-23): today's market value from the active loan, and the cost
 * basis, the purchase price plus the improvements to date, $0 in a year whose market value is $0.
 */
import { describe, expect, it } from "vitest";
import {
  homeMarketValue,
  homeValueAtCostBasis,
  loanMarketValue,
} from "@/lib/pure/net-worth/home-value";

const loan = (over: {
  isActive?: boolean;
  propertyValuePurchase?: string;
  propertyValueEstimated?: string | null;
}) => ({
  isActive: true,
  propertyValuePurchase: "400000",
  propertyValueEstimated: null,
  ...over,
});

describe("loanMarketValue", () => {
  it("is a loan's estimated value, else its purchase price, active or not", () => {
    expect(loanMarketValue(loan({ propertyValueEstimated: "500000" }))).toBe(
      500_000,
    );
    expect(loanMarketValue(loan({ isActive: false }))).toBe(400_000);
  });
});

describe("homeMarketValue", () => {
  it("is the active loan's estimated value", () => {
    const loans = [
      loan({ isActive: false, propertyValueEstimated: "300000" }),
      loan({ propertyValueEstimated: "500000" }),
    ];
    expect(homeMarketValue(loans)).toBe(500_000);
  });

  it("with no estimate, the purchase price", () => {
    expect(homeMarketValue([loan({})])).toBe(400_000);
  });

  it("an estimate of $0 stays $0", () => {
    expect(homeMarketValue([loan({ propertyValueEstimated: "0" })])).toBe(0);
  });

  it("with no loan, $0", () => {
    expect(homeMarketValue([])).toBe(0);
  });
});

describe("homeValueAtCostBasis", () => {
  it("is the purchase price plus the improvements to date", () => {
    expect(homeValueAtCostBasis([loan({})], 500_000, 20_000)).toBe(420_000);
  });

  it("reads the active loan's purchase price, not the first loan's", () => {
    const loans = [
      loan({ isActive: false, propertyValuePurchase: "250000" }),
      loan({ propertyValuePurchase: "400000" }),
    ];
    expect(homeValueAtCostBasis(loans, 500_000, 0)).toBe(400_000);
  });

  it("with no loan marked active, reads the first loan", () => {
    const loans = [
      loan({ isActive: false, propertyValuePurchase: "250000" }),
      loan({ isActive: false, propertyValuePurchase: "400000" }),
    ];
    expect(homeValueAtCostBasis(loans, 300_000, 1_000)).toBe(251_000);
  });

  it("is $0 when the home's market value is $0: that year counts no home", () => {
    expect(homeValueAtCostBasis([loan({})], 0, 20_000)).toBe(0);
  });

  it("with no loan, the improvements alone (a home recorded without a loan)", () => {
    expect(homeValueAtCostBasis([], 350_000, 20_000)).toBe(20_000);
  });
});
