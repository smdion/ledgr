/**
 * Money Guy's growth rate (growth-rule.ts), worked by hand from what Know Your Number publishes: 10%
 * at 20 or younger, 0.1 point lower for each year of age, 5.5% at 65 or older; the rate at today's
 * age holds for the whole plan and compounds monthly.
 */
import { describe, it, expect } from "vitest";
import {
  compoundedMonthly,
  publishedRateAtAge,
} from "@/lib/pure/simulation/growth-rule";
import { growthOfOneDollar } from "@/lib/pure/retirement/growth-of-one-dollar";

const RULE = { startAge: 20, startRate: 0.1, endAge: 65, endRate: 0.055 };

describe("the published rate by age", () => {
  it.each([
    [0, 0.1],
    [20, 0.1],
    [21, 0.099],
    [30, 0.09],
    [35, 0.085],
    [40, 0.08],
    [64, 0.056],
    [65, 0.055],
    [90, 0.055],
  ])("at %i it is %f", (age, rate) => {
    expect(publishedRateAtAge(RULE, age)).toBe(rate);
  });
});

describe("a dollar grown at the rate", () => {
  it("sim/MG1 [SIM-34] is worth at 65 what Money Guy's own table says, from each starting age", () => {
    const table = [
      [20, 88.35],
      [25, 44.04],
      [30, 23.06],
      [35, 12.69],
      [40, 7.34],
      [45, 4.46],
      [50, 2.85],
      [55, 1.91],
      [60, 1.35],
    ] as const;
    for (const [age, published] of table) {
      const yearly = compoundedMonthly(publishedRateAtAge(RULE, age));
      const worth = growthOfOneDollar(yearly, 65 - age);
      expect(worth.toFixed(2), `from ${age}`).toBe(published.toFixed(2));
    }
  });
});
