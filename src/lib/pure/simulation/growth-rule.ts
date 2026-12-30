/**
 * Money Guy's growth rate as Know Your Number publishes it (reference-data/return-rates.json): a
 * rate by the age a plan starts at, compounded monthly. A profile that chose Money Guy grows at the
 * rate for today's age until the primary person reaches the rule's end age, then at its end rate.
 * That second step is Ledgr's own: Money Guy publishes no rate for each year past the end age.
 */
import type { ReturnBand } from "./return-rate-breakpoints";

export type GrowthRule = {
  startAge: number;
  startRate: number;
  endAge: number;
  endRate: number;
};

/** The published yearly rate for a plan started at `age`: the start rate up to the start age, the
 *  end rate from the end age, and the same step lower for each year of age between. */
export function publishedRateAtAge(rule: GrowthRule, age: number): number {
  if (age <= rule.startAge) return rule.startRate;
  if (age >= rule.endAge) return rule.endRate;
  const share = (age - rule.startAge) / (rule.endAge - rule.startAge);
  const rate = rule.startRate - (rule.startRate - rule.endRate) * share;
  // The published rates have one decimal of a percent; this only drops the division's noise.
  return Number(rate.toFixed(6));
}

/** What a yearly rate earns in a year when it compounds monthly. */
export const compoundedMonthly = (yearlyRate: number) =>
  (1 + yearlyRate / 12) ** 12 - 1;

/** What a plan grows at under the rule, by the primary person's age: the rate for `currentAge`, then
 *  the end rate from the end age, whenever the plan retires. */
export const growthRuleLine = (
  rule: GrowthRule,
  currentAge: number,
): ReturnBand[] => [
  { age: 0, rate: compoundedMonthly(publishedRateAtAge(rule, currentAge)) },
  { age: rule.endAge, rate: compoundedMonthly(rule.endRate) },
];
