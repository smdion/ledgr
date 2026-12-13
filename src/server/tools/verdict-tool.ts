/** The chat's plan verdict tool: the one plan verdict reading for today's saved plan. It reads
 *  the last Simulation run and never starts one. */
import { z } from "zod/v4";
import { PLAN_VERDICT_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import type { PlanVerdictReading } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  FAILURE_REASONS,
  notReady,
  RETIREMENT_MEANINGS as M,
} from "@/server/readings/meanings/retirement-projection";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import { figure, planYearFigure, RATES } from "./figures";
import { defineTool } from "./registry";

/** The Projection's half: whether it holds at fixed returns, and the year it fails. */
function projectionOf({ baseline }: PlanVerdictReading) {
  if ("absent" in baseline) return baseline;
  const { failure } = baseline;
  return {
    holds: figure(baseline.holds, M.holds),
    ...(failure && {
      failure: {
        ...planYearFigure(failure, M.failureYear),
        reason: figure(FAILURE_REASONS[failure.reason], M.failureReason),
      },
    }),
  };
}

/** The Simulation's half: the last run's success rate against the bar, or why there's none. */
function simulationOf({ simulated }: PlanVerdictReading) {
  if ("absent" in simulated)
    return simulated.absent === "notRun"
      ? { absent: simulated.absent, says: PLAN_VERDICT_NOT_RUN }
      : simulated;
  const { failure } = simulated;
  return {
    successRate: figure(simulated.successRate, S.successRate),
    meetsBar: figure(simulated.meetsBar, S.meetsBar),
    bar: figure(simulated.bar, S.bar),
    ...(failure && {
      failure: {
        ...planYearFigure(failure, S.failureYear),
        reason:
          failure.reason &&
          figure(FAILURE_REASONS[failure.reason], S.failureReason),
      },
    }),
    ranAt: figure(simulated.ranAt, S.ranAt),
  };
}

export const retirementVerdict = defineTool({
  name: "retirement_verdict",
  description:
    "Call this first for whether the retirement plan is on track: Ledgr's verdict for today's saved plan. Lead with `pageSays`, Ledgr's own words for it, and never state a verdict it doesn't. `verdict` is onTrack only when the Projection holds and the Simulation clears Ledgr's bar; neither half alone makes the plan on track. `projection` (fixed returns) and `simulation` (the last run; never started here) each give their own half. Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.readings.getPlanVerdict",
  // No input: the server builds the saved plan's.
  args: () => undefined,
  shape: (reading) => {
    if (reading.leads === "none") {
      const { baseline } = reading;
      return notReady("absent" in baseline ? baseline.why : null);
    }
    return {
      ready: true as const,
      rates: RATES,
      pageSays: reading.sentence,
      leads: reading.leads,
      verdict: reading.verdict.kind,
      projection: projectionOf(reading),
      simulation: simulationOf(reading),
    };
  },
});
