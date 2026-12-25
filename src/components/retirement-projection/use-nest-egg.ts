/** The nest egg reading for the page's Simulation input, which the hero words. */
import { useEffect } from "react";
import { shownNestEgg } from "@/lib/pure/retirement/shown-nest-egg";
import { trpc } from "@/lib/trpc";
import type { ProjectionState } from "./projection-table-types";

/** The hero's main-view nest egg and end balance in the shown dollars, read again as each run lands.
 *  Null keeps the page's own figures: a person filter, a view with its own run, or a reading not
 *  yet read, failed, or of another run than the page shows. */
export function useNestEgg(
  state: Pick<
    ProjectionState,
    | "simulationQueryInput"
    | "mcQuery"
    | "dollarMode"
    | "isPersonFiltered"
    | "viewSimulation"
  >,
) {
  const utils = trpc.useUtils();
  const { data } = trpc.projection.readings.getNestEgg.useQuery(
    state.simulationQueryInput,
  );
  const ranAt = state.mcQuery.dataUpdatedAt;
  useEffect(() => {
    if (ranAt) void utils.projection.readings.getNestEgg.invalidate();
  }, [ranAt, utils]);
  const { run, inputs, readsOwn } = state.viewSimulation;
  if (state.isPersonFiltered || readsOwn) return null;
  if (!data?.atRetirement) return null;
  const readRun = "ranAt" in data.simulated ? data.simulated.ranAt : null;
  if (run && (!readRun || readRun !== inputs?.computedAt)) return null;
  return {
    nestEgg: shownNestEgg(data.atRetirement, state.dollarMode),
    end: shownNestEgg(data.atEnd, state.dollarMode),
    peak: data.peak[state.dollarMode === "nominal" ? "nominal" : "today"]
      .balance,
  };
}
