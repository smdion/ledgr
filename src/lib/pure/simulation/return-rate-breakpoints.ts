/**
 * The plan's growth rates by age as breakpoints: a row's rate applies from its age to the next row.
 * `returnRateAtAge` is their one reading.
 */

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

/** A run of ages, both included, that all grow at one rate. */
export interface RateStretch {
  fromAge: number;
  toAge: number;
  rate: number;
}

/** The rates in effect from `fromAge` to `toAge`, both included, as runs of ages at one rate.
 *  An age below the first breakpoint has no rate and is left out. */
export function rateStretches(
  breakpoints: Iterable<readonly [number, number]>,
  fromAge: number,
  toAge: number,
): RateStretch[] {
  const pairs = [...breakpoints];
  const stretches: RateStretch[] = [];
  for (let age = fromAge; age <= toAge; age++) {
    const rate = returnRateAtAge(pairs, age);
    if (rate === null) continue;
    const last = stretches.at(-1);
    if (last?.rate === rate) last.toAge = age;
    else stretches.push({ fromAge: age, toAge: age, rate });
  }
  return stretches;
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
