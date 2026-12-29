/**
 * The shipped growth rule (reference-data/return-rates.json): a yearly rate up to a start age,
 * sliding evenly to an end rate at the plan's retirement age, and flat after. A profile that
 * chose Money Guy grows at it.
 */
import type { ReturnBand } from "./return-rate-breakpoints";

export type GrowthRule = {
  startAge: number;
  startRate: number;
  endRate: number;
};

/** A rate to 6 decimals, so an age whose rate repeats the one before starts no row. */
const atTablePrecision = (rate: number) => Number(rate.toFixed(6));

/** The rule's rate at `age` for a plan retiring at `retirementAge`. From the retirement age on
 *  it is the end rate, even below the start age. */
export function ruleRateAtAge(
  rule: GrowthRule,
  retirementAge: number,
  age: number,
): number {
  if (age >= retirementAge) return rule.endRate;
  if (age <= rule.startAge) return rule.startRate;
  const share = (age - rule.startAge) / (retirementAge - rule.startAge);
  return atTablePrecision(
    rule.startRate - (rule.startRate - rule.endRate) * share,
  );
}

/** The rule as return-table breakpoints from age 0 for a plan retiring at `retirementAge`:
 *  one row each time the rate changes, the last at the retirement age. */
export function ruleLine(
  rule: GrowthRule,
  retirementAge: number,
): ReturnBand[] {
  const bands: ReturnBand[] = [];
  for (let age = 0; age <= Math.max(0, retirementAge); age++) {
    const rate = ruleRateAtAge(rule, retirementAge, age);
    if (bands.at(-1)?.rate !== rate) bands.push({ age, rate });
  }
  return bands;
}
