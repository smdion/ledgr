/**
 * The return-rate table as breakpoints: a row's rate applies from its age to the next row.
 * `returnRateAtAge` is its one reading. The router drops rows repeating the previous rate.
 */

/** What the projection cards say when no breakpoint is at or below the
 *  household's current age (`notConfigured: "no_return_rate"`). The shipped rates start at age 0,
 *  so only a table whose first row sits above that age reads so. */
export const NO_RETURN_RATE_MESSAGE =
  "Set a growth rate first: projections need a growth rate from your current age on.";

/** The rate in effect at `age`: the breakpoint with the highest age at or
 *  below it, or null below the first breakpoint (each caller decides what
 *  that means). Takes `[age, rate]` pairs in any order — a Map works as is. */
export function returnRateAtAge(
  breakpoints: Iterable<readonly [number, number]>,
  age: number,
): number | null {
  let bestAge = -Infinity;
  let rate: number | null = null;
  for (const [a, r] of breakpoints)
    if (a <= age && a > bestAge) {
      bestAge = a;
      rate = r;
    }
  return rate;
}

/** One band of the plan's return table: its nominal yearly return from this age on. */
export interface ReturnBand {
  age: number;
  rate: number;
}

/** The first plan age where the fixed growth rate is above the shipped rate at that age, and
 *  who publishes the shipped rates. */
export interface GrowthAboveShipped {
  age: number;
  rate: number;
  shipped: number;
  sourceName: string;
}

/** A rate at the table's precision (decimal(8,6)), so a row equal to the shipped one is equal. */
const atTablePrecision = (rate: number) => Number(rate.toFixed(6));

/** The first age from `fromAge` to `toAge` where the table's rate in effect is above the shipped
 *  rate in effect, with both rates; null when no age is. */
export function firstAgeAboveShipped(
  table: readonly ReturnBand[],
  shipped: readonly ReturnBand[],
  fromAge: number,
  toAge: number,
): Omit<GrowthAboveShipped, "sourceName"> | null {
  const pairs = (bands: readonly ReturnBand[]) =>
    bands.map((b) => [b.age, b.rate] as const);
  const own = pairs(table);
  const line = pairs(shipped);
  for (let age = fromAge; age <= toAge; age++) {
    const rate = returnRateAtAge(own, age);
    const shippedRate = returnRateAtAge(line, age);
    if (
      rate !== null &&
      shippedRate !== null &&
      atTablePrecision(rate) > atTablePrecision(shippedRate)
    )
      return { age, rate, shipped: shippedRate };
  }
  return null;
}

/** The mean of the rates in effect at each age from `fromAge` to `toAge`, both included.
 *  An age below the first breakpoint has no rate and is left out; null when no age has one. */
export function averageRateOverAges(
  breakpoints: Iterable<readonly [number, number]>,
  fromAge: number,
  toAge: number,
): number | null {
  const pairs = [...breakpoints];
  const rates: number[] = [];
  for (let age = fromAge; age <= toAge; age++) {
    const rate = returnRateAtAge(pairs, age);
    if (rate !== null) rates.push(rate);
  }
  if (rates.length === 0) return null;
  return rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
}

/** The plan's average growth rate over its working years: the rate in effect at each age from
 *  today's up to, not including, the retirement age (`isWorkingYear`); today's alone once
 *  retired. Null when no age has a rate. */
export function accumulationAverageRate(
  returnRates: readonly { label: string; rate: number }[],
  currentAge: number,
  retirementAge: number,
): number | null {
  return averageRateOverAges(
    returnRatesByAge(returnRates),
    currentAge,
    Math.max(currentAge, retirementAge - 1),
  );
}

/** The engine's per-age rates (`{ label: "Age 39", rate }`) as an age → rate map: the
 *  breakpoints `returnRateAtAge` reads. A label with no number is skipped. */
export function returnRatesByAge(
  returnRates: readonly { label: string; rate: number }[],
): Map<number, number> {
  const byAge = new Map<number, number>();
  for (const r of returnRates) {
    const ageMatch = r.label.match(/(\d+)/);
    if (ageMatch) byAge.set(Number(ageMatch[1]), r.rate);
  }
  return byAge;
}

/** Ids of rows whose rate equals the previous breakpoint's (rates compared
 *  at the column's precision, decimal(8,6)). */
export function redundantReturnRateIds(
  rows: { id: number; age: number; rateOfReturn: string | number }[],
): number[] {
  const sorted = [...rows].sort((a, b) => a.age - b.age);
  return sorted
    .filter(
      (r, i) =>
        i > 0 &&
        Math.abs(Number(r.rateOfReturn) - Number(sorted[i - 1]!.rateOfReturn)) <
          5e-7,
    )
    .map((r) => r.id);
}
