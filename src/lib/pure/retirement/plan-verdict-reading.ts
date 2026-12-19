/**
 * The plan verdict reading: the Projection's outcome at fixed returns, the Simulation's cached
 * run against the one bar, and the verdict that weighs both. The printed report and the chat word it.
 */
import { PLAN_VERDICT_SENTENCES } from "@/lib/config/display-labels/plan-verdict-sentences";
import {
  SIMULATION_CONFIDENCE_THRESHOLD,
  simulationRateTone,
} from "@/lib/config/simulation-bar";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";
import { assessPlan, dominantFailureReason } from "./plan-outcome";

/** What the reading takes from a Simulation run. */
export type PlanVerdictRun = Pick<
  MonteCarloResult,
  "successRate" | "failureReasonRates"
> & {
  distributions: Pick<MonteCarloResult["distributions"], "failureAge">;
};

/** The Simulation's cached run for the plan's input, or a null result when none is cached or
 *  the Simulation isn't set up. */
export type PlanVerdictPeek = {
  result: PlanVerdictRun | null;
  computedAt: string | null;
  notConfigured?: SimulationNotConfigured;
};

/** The Projection at fixed returns with the people it ran on, or why it isn't set up; and the
 *  run's notes (the page's own words). */
export type PlanVerdictBaseline = { notes?: readonly string[] } & (
  | {
      result: Pick<ProjectionResult, "projectionByYear">;
      perPersonSettings: readonly PlanPerson[];
    }
  | { result: null; notConfigured?: ProjectionNotConfigured }
);

type VerdictKind = keyof typeof PLAN_VERDICT_SENTENCES;

/**
 * On track only when the Projection holds and the Simulation clears the one bar. Either one
 * failing needs attention. A Projection that holds waits for a finished Simulation run, or
 * names a Simulation that isn't set up.
 */
function verdictKind(
  holds: boolean | null,
  meetsBar: boolean | null,
  simulationSetUp: boolean,
): VerdictKind {
  if (holds === null) return "notConfigured";
  if (!holds || meetsBar === false) return "needsAttention";
  if (meetsBar) return "onTrack";
  return simulationSetUp ? "waitsForSimulation" : "simulationNotSetUp";
}

export function planVerdictReadingOf(
  baseline: PlanVerdictBaseline,
  peek: PlanVerdictPeek,
) {
  const years = baseline.result?.projectionByYear ?? [];
  const first = years[0];
  const people = baseline.result ? baseline.perPersonSettings : [];
  const outcome = baseline.result ? assessPlan(baseline.result) : null;
  const run = peek.result;
  const meetsBar = run
    ? run.successRate >= SIMULATION_CONFIDENCE_THRESHOLD
    : null;
  const kind = verdictKind(
    outcome?.succeeded ?? null,
    meetsBar,
    !peek.notConfigured,
  );
  const medianFailureAge = run?.distributions.failureAge?.median;
  const failureAge =
    medianFailureAge === undefined ? null : Math.round(medianFailureAge);
  return {
    topic: "planVerdict" as const,
    asOf: first ? { year: first.year, age: first.age } : null,
    /** The plan's first year and everyone's age then. */
    today: first ? planYear(first.year, people) : null,
    baseline: outcome
      ? {
          holds: outcome.succeeded,
          failure: outcome.succeeded
            ? null
            : {
                ...planYear(outcome.failureYear, people),
                reason: outcome.failureReason,
              },
          endYear: years.at(-1)?.year ?? null,
        }
      : {
          absent: "notConfigured" as const,
          why: baseline.result ? null : (baseline.notConfigured ?? null),
        },
    simulated: run
      ? {
          successRate: run.successRate,
          meetsBar: meetsBar === true,
          bar: SIMULATION_CONFIDENCE_THRESHOLD,
          tone: simulationRateTone(run.successRate),
          /** The failing trials' median age and most common reason; null when fewer than 5%
           *  of trials fail. */
          failure:
            failureAge === null || !first
              ? null
              : {
                  ...planYear(yearOfPlanAge(first, failureAge), people),
                  reason: dominantFailureReason(run.failureReasonRates),
                },
          ranAt: peek.computedAt,
        }
      : peek.notConfigured
        ? { absent: "notConfigured" as const, why: peek.notConfigured }
        : { absent: "notRun" as const },
    /** The verdict weighs the Simulation once it has run, else the Projection alone. */
    leads: run
      ? ("simulated" as const)
      : outcome
        ? ("baseline" as const)
        : ("none" as const),
    verdict: { kind },
    sentence: PLAN_VERDICT_SENTENCES[kind],
    notes: baseline.notes ?? [],
  };
}

export type PlanVerdictReading = ReturnType<typeof planVerdictReadingOf>;
