/** The plan verdict reading for the page's Simulation input, which the hero words. */
import { useEffect } from "react";
import { trpc, type RouterInputs } from "@/lib/trpc";

/** The reading peeks the run's cache, so it is read again each time the main run's data lands
 *  (`ranAt`, its update time; 0 before any). Undefined while it loads. */
export function usePlanVerdict(
  input: NonNullable<RouterInputs["projection"]["readings"]["getPlanVerdict"]>,
  ranAt: number,
) {
  const utils = trpc.useUtils();
  const { data } = trpc.projection.readings.getPlanVerdict.useQuery(input);
  useEffect(() => {
    if (ranAt) void utils.projection.readings.getPlanVerdict.invalidate();
  }, [ranAt, utils]);
  return data;
}
