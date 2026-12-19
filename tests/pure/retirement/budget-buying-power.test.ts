/** What a raise strategy's Retirement budget buys in a later year, in today's dollars.
 *  Hand-worked. */
import { describe, it, expect } from "vitest";
import { budgetBuyingPower } from "@/lib/pure/retirement/budget-buying-power";

describe("budgetBuyingPower", () => {
  it("keeps (1 + raise) / (1 + inflation) of the year before's, each year", () => {
    // A 2.0% raise under 3.5% inflation: 1.02 / 1.035 = 0.98551 a year.
    expect(budgetBuyingPower(0.02, 0.035, 1)).toBeCloseTo(0.985507, 6);
    // 44 years: 0.98551^44 = 0.526.
    expect(budgetBuyingPower(0.02, 0.035, 44)).toBeCloseTo(0.52606, 4);
  });

  it("holds when the raise matches inflation, and grows when it is above", () => {
    expect(budgetBuyingPower(0.03, 0.03, 30)).toBe(1);
    expect(budgetBuyingPower(0.04, 0.03, 10)).toBeGreaterThan(1);
  });

  it("is the whole budget in the first retirement year", () => {
    expect(budgetBuyingPower(0.02, 0.035, 0)).toBe(1);
  });
});
