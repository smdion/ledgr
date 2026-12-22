/** The rate a typical run compounds at from now to the plan's end: today's rate for each age,
 *  compounded. */
import { describe, it, expect } from "vitest";
import { lifetimeMedianRate } from "@/lib/pure/simulation/lifetime-rate";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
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
const base = {
  assetClasses,
  correlations,
  glidePath,
  inflationRate: 0.03,
  fromAge: 35,
  toAge: 64,
};
const todayRate = (extra: Partial<Parameters<typeof shownReturnStats>[0]>) => {
  const shown = shownReturnStats({
    age: 35,
    assetClasses,
    correlations,
    glidePath,
    inflationRate: 0.03,
    ...extra,
  });
  return geometricMean(shown.expectedReturn, shown.volatility);
};

describe("lifetimeMedianRate", () => {
  it("a mix that shifts toward bonds with age compounds below today's rate", () => {
    const lifetime = lifetimeMedianRate(base);
    const today = todayRate({});
    expect(lifetime).toBeLessThan(today);
    // Hand check: the 30 yearly rates, each from its own age's mix, compound to the same figure.
    let growth = 1;
    for (let age = 35; age <= 64; age++) growth *= 1 + todayRate({ age });
    expect(lifetime).toBeCloseTo(growth ** (1 / 30) - 1, 12);
  });

  it("a centred run takes each age's own rate: Money Guy's table, 10% to 54 then 6%", () => {
    const centreRates = [
      { label: "Age 35", rate: 0.1 },
      { label: "Age 55", rate: 0.06 },
    ];
    const lifetime = lifetimeMedianRate({ ...base, centreRates });
    const expected = Math.exp((20 * Math.log(1.1) + 10 * Math.log(1.06)) / 30);
    expect(lifetime).toBeCloseTo(expected - 1, 6);
    expect(todayRate({ centreRates })).toBeCloseTo(0.1, 6);
    expect(lifetime).not.toBeCloseTo(todayRate({ centreRates }), 2);
  });

  it("a single year is that year's rate", () => {
    expect(lifetimeMedianRate({ ...base, toAge: 35 })).toBeCloseTo(
      todayRate({}),
      12,
    );
  });
});
