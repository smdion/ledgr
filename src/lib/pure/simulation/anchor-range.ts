import type { MonteCarloPercentileBand } from "./monte-carlo.types";

/** The rate range (p25–p75) the runs' guardrails anchored on, from the first retirement year
 *  that has one. Undefined for a strategy with no anchor, or with no run to read. */
export function gkAnchorRangeOf(
  bands: readonly Pick<MonteCarloPercentileBand, "assumptions">[] | undefined,
): { p25: number; p75: number } | undefined {
  return bands?.find((band) => band.assumptions?.gkAnchorRange)?.assumptions
    ?.gkAnchorRange;
}
