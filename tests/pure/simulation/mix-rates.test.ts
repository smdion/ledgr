/**
 * The rate a mix grows at: the return a typical run compounds at, above inflation, with the plan's
 * inflation on top. Worked by hand. A class's mean is its yearly average, so the compounding rate
 * takes the swings' drag off it: (1 + mean) / sqrt(1 + (swing / (1 + mean))^2) - 1.
 */
import { describe, expect, it } from "vitest";
import { mixRateLine } from "@/lib/pure/simulation/mix-rates";

const steady = { id: 1, name: "Steady", meanReturn: 0.05, stdDev: 0 };
const cash = { id: 2, name: "Cash", meanReturn: 0.01, stdDev: 0 };
const line = (over: Partial<Parameters<typeof mixRateLine>[0]> = {}) =>
  mixRateLine({
    assetClasses: [steady, cash],
    correlations: [],
    glidePath: [{ age: 40, allocations: { 1: 1 } }],
    inflationRate: 0.03,
    toAge: 95,
    ...over,
  });

describe("mixRateLine", () => {
  it("one class with no swings: its return with inflation on top, one row for every age", () => {
    // 1.05 x 1.03 = 1.0815.
    const rows = line();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.age).toBe(0);
    expect(rows[0]!.rate).toBeCloseTo(0.0815, 10);
  });

  it("higher inflation raises the rate, and the growth above inflation stays", () => {
    // 1.05 x 1.05 = 1.1025.
    expect(line({ inflationRate: 0.05 })[0]!.rate).toBeCloseTo(0.1025, 10);
  });

  it("swings lower the rate: 5% with a 20% swing compounds at 3.15%", () => {
    // 1.05 / sqrt(1 + (0.2 / 1.05)^2) = 1.031455; x 1.03 = 1.062399.
    const rows = line({ assetClasses: [{ ...steady, stdDev: 0.2 }, cash] });
    expect(rows[0]!.rate).toBeCloseTo(0.062399, 5);
  });

  it("slides between a mix's ages and ends at the plan's last age", () => {
    const rows = line({
      glidePath: [
        { age: 60, allocations: { 1: 1 } },
        { age: 62, allocations: { 2: 1 } },
      ],
      toAge: 61,
    });
    // 61 is half way: 3% above inflation. 1.03 x 1.03 = 1.0609.
    expect(rows.map((r) => r.age)).toEqual([0, 61]);
    expect(rows[1]!.rate).toBeCloseTo(0.0609, 10);
  });
});
