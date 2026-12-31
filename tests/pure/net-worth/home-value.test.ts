/**
 * The home's value (CALCULATIONS HH-23): today's market value, and the cost basis, the purchase
 * price plus the improvements to date, $0 in a year whose market value is $0.
 */
import { describe, expect, it } from "vitest";
import {
  homeMarketValue,
  homeValueAtCostBasis,
} from "@/lib/pure/net-worth/home-value";
import { zHome } from "@/lib/pure/net-worth/home.schema";

const home = (estimatedValue: string | null) => ({
  purchasePrice: "400000",
  estimatedValue,
});

describe("homeMarketValue", () => {
  it("is the estimated value, else the purchase price", () => {
    expect(homeMarketValue(home("500000"))).toBe(500_000);
    expect(homeMarketValue(home(null))).toBe(400_000);
  });

  it("an estimate of $0 stays $0", () => {
    expect(homeMarketValue(home("0"))).toBe(0);
  });

  it("with no home, $0", () => {
    expect(homeMarketValue(null)).toBe(0);
  });
});

describe("homeValueAtCostBasis", () => {
  it("adds the improvements to the purchase price, whatever the market value", () => {
    expect(homeValueAtCostBasis(home(null), 500_000, 20_000)).toBe(420_000);
  });

  it("so a save asks for the purchase price, and an estimate can be left out only as null", () => {
    const saved = { purchasePrice: "400000", estimatedValue: null };
    expect(zHome.parse(saved)).toEqual(saved);
    for (const bad of [
      { ...saved, purchasePrice: "" },
      { ...saved, purchasePrice: null },
      { ...saved, estimatedValue: "-1" },
      { purchasePrice: "400000" },
    ])
      expect(zHome.safeParse(bad).success).toBe(false);
  });

  it("is $0 in a year the home was worth $0", () => {
    expect(homeValueAtCostBasis(home(null), 0, 20_000)).toBe(0);
  });

  it("with no home entered, a past year's home counts its improvements alone", () => {
    expect(homeValueAtCostBasis(null, 350_000, 20_000)).toBe(20_000);
  });
});
