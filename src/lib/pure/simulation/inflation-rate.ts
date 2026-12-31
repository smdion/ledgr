/**
 * The plan's inflation rate and Spending raise as the engine runs
 * them. The engine, its inflation path and every view that compounds the
 * plan's flat rate read them here. Imports by path: the migrator bundles this
 * file (v0128-held-rates.ts).
 */
import {
  MAX_INFLATION_RATE,
  MAX_POST_RETIREMENT_RAISE,
  MIN_INFLATION_RATE,
  MIN_POST_RETIREMENT_RAISE,
} from "../../constants";

/** A stored rate held to MIN_INFLATION_RATE..MAX_INFLATION_RATE, both
 *  included. A rate that isn't a number passes through. */
export function clampInflationRate(rate: number): number {
  if (rate > MAX_INFLATION_RATE) return MAX_INFLATION_RATE;
  return rate < MIN_INFLATION_RATE ? MIN_INFLATION_RATE : rate;
}

/** A stored raise held to MIN_POST_RETIREMENT_RAISE..MAX_POST_RETIREMENT_RAISE;
 *  no raise stays none. */
export function clampPostRetirementRaise(raise: number): number;
export function clampPostRetirementRaise(
  raise: number | undefined,
): number | undefined;
export function clampPostRetirementRaise(
  raise: number | undefined,
): number | undefined {
  if (raise === undefined) return undefined;
  if (raise > MAX_POST_RETIREMENT_RAISE) return MAX_POST_RETIREMENT_RAISE;
  return raise < MIN_POST_RETIREMENT_RAISE ? MIN_POST_RETIREMENT_RAISE : raise;
}

/** A stored pay raise held to -100% or more: pay never falls below $0 (year-salary.ts). */
export const clampSalaryRaise = (raise: number) => (raise < -1 ? -1 : raise);

/** A return above inflation combined with a year's inflation: the return including it. */
export function withInflation(aboveInflation: number, inflation: number) {
  return (1 + aboveInflation) * (1 + inflation) - 1;
}
