/**
 * The shipped growth rule's line (growth-rule.ts): 10% to age 20, sliding evenly to 5.5% at the
 * plan's retirement age, flat after. Hand-worked from the rule, not from the code.
 */
import { describe, it, expect } from "vitest";
import { ruleLine, ruleRateAtAge } from "@/lib/pure/simulation/growth-rule";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";

const RULE = { startAge: 20, startRate: 0.1, endRate: 0.055 };
const atAge = (retirementAge: number, age: number) =>
  returnRateAtAge(
    ruleLine(RULE, retirementAge).map((b) => [b.age, b.rate] as const),
    age,
  );

describe("the rule's line", () => {
  it("sim/MG1 [SIM-34] retiring at 65: 0.1 point a year, the Wealth Multiplier as published", () => {
    const line = ruleLine(RULE, 65);
    expect(line).toHaveLength(46);
    expect(line[0]).toEqual({ age: 0, rate: 0.1 });
    expect(line[1]).toEqual({ age: 21, rate: 0.099 });
    expect(line.at(-1)).toEqual({ age: 65, rate: 0.055 });
    expect(atAge(65, 19)).toBe(0.1);
    expect(atAge(65, 40)).toBe(0.08);
    expect(atAge(65, 64)).toBe(0.056);
    expect(atAge(65, 90)).toBe(0.055);
  });

  it("retiring at 60: 4.5 points over 40 years, 0.1125 point a year", () => {
    expect(ruleLine(RULE, 60)).toHaveLength(41);
    expect(atAge(60, 20)).toBe(0.1);
    // 10% − 10 × 0.1125 = 8.875%.
    expect(atAge(60, 30)).toBe(0.08875);
    // 10% − 39 × 0.1125 = 5.6125%.
    expect(atAge(60, 59)).toBe(0.056125);
    expect(atAge(60, 60)).toBe(0.055);
    expect(atAge(60, 75)).toBe(0.055);
  });

  it("retiring at 62: each rate at the table's 6 decimals", () => {
    // 10% − 4.5 / 42 = 9.892857…%.
    expect(ruleRateAtAge(RULE, 62, 21)).toBe(0.098929);
    // 10% − 21 × 4.5 / 42 = 7.75%.
    expect(ruleRateAtAge(RULE, 62, 41)).toBe(0.0775);
  });

  it("retiring at or before the start age: 10% below the retirement age, 5.5% from it", () => {
    expect(ruleLine(RULE, 21)).toEqual([
      { age: 0, rate: 0.1 },
      { age: 21, rate: 0.055 },
    ]);
    expect(ruleLine(RULE, 20)).toEqual([
      { age: 0, rate: 0.1 },
      { age: 20, rate: 0.055 },
    ]);
    expect(ruleLine(RULE, 15)).toEqual([
      { age: 0, rate: 0.1 },
      { age: 15, rate: 0.055 },
    ]);
  });

  it("retiring at 0 or before: 5.5% at every age", () => {
    expect(ruleLine(RULE, 0)).toEqual([{ age: 0, rate: 0.055 }]);
    expect(ruleLine(RULE, -3)).toEqual([{ age: 0, rate: 0.055 }]);
  });
});
