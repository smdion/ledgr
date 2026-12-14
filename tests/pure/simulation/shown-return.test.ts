/** The return the Simulation card shows, and the mix's median rates the uncentred line runs on. */
import { describe, it, expect } from "vitest";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import { medianReturnRates } from "@/lib/pure/simulation/median-return-rates";
import { geometricMean } from "@/lib/pure/simulation/random";

const assetClasses = [
  { id: 1, name: "Stocks", meanReturn: 0.1, stdDev: 0.18 },
  { id: 2, name: "Bonds", meanReturn: 0.04, stdDev: 0.06 },
];
const correlations = [{ classAId: 1, classBId: 2, correlation: 0.2 }];
const glidePath = [
  { age: 35, allocations: { 1: 0.8, 2: 0.2 } },
  { age: 65, allocations: { 1: 0.4, 2: 0.6 } },
];
const plan = {
  asOfDate: new Date(2026, 5, 1),
  currentAge: 35,
  retirementYear: 2046,
  projectionEndYear: 2056,
};
const table = [{ label: "Age 35", rate: 0.06 }];
const args = { age: 35, assetClasses, correlations, glidePath };

describe("shownReturnStats", () => {
  it("shows the mix's own stats when not centred", () => {
    const own = shownReturnStats({
      ...args,
      returnRates: table,
      centred: false,
    });
    const rates = medianReturnRates(
      plan,
      glidePath,
      assetClasses,
      correlations,
    );
    expect(geometricMean(own.expectedReturn, own.volatility)).toBeCloseTo(
      rates[0]!.rate,
      10,
    );
  });

  it("moves the mix to the table's level when centred", () => {
    const shown = shownReturnStats({
      ...args,
      returnRates: table,
      centred: true,
    });
    expect(geometricMean(shown.expectedReturn, shown.volatility)).toBeCloseTo(
      0.06,
      6,
    );
  });
});

describe("medianReturnRates", () => {
  it("lists a rate for each plan age", () => {
    const rates = medianReturnRates(
      plan,
      glidePath,
      assetClasses,
      correlations,
    );
    expect(rates).toHaveLength(31);
    expect(rates[0]!.label).toBe("Age 35");
  });
});
