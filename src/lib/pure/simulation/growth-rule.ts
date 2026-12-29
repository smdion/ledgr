/**
 * Money Guy's growth rate as Know Your Number publishes it (reference-data/return-rates.json): one
 * rate for the whole plan, by the age it starts at, compounded monthly. A profile that chose Money
 * Guy grows at it every year, before and after retirement.
 */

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
