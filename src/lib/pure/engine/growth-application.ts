/** The return rate a year's growth applies, from the plan's rate breakpoints. */
import { MIN_RETURN_RATE } from "../../constants";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";

/**
 * Return rate for an age from a sparse breakpoint map: the breakpoint at or below `age`, throws
 * if none, floored at `MIN_RETURN_RATE`. Shared by growth and lookaheads (RMD smoothing).
 */
export function resolveReturnRateForAge(
  returnRateMap: ReadonlyMap<number, number>,
  age: number,
): number {
  // A trial has an entry at every age: no scan.
  const rate = returnRateMap.get(age) ?? returnRateAtAge(returnRateMap, age);
  if (rate === null) {
    throw new Error(
      `No growth rate for age ${age}. Choose what the profile grows at in ${RETIREMENT_PROFILE_PLACE}.`,
    );
  }
  return Math.max(MIN_RETURN_RATE, rate);
}
