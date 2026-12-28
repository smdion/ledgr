/**
 * The Coast FIRE reading: Baseline's answer, the Simulation's cached run, which one leads, the
 * verdict, whose age in which year, and the sentence. Every surface words this one reading.
 */
import type { CoastFireResult } from "./coast-fire";
import {
  coastFireHeadline,
  coastFireScenario,
  coastFireStopTodayGap,
  type CoastFireHeadline,
  type SimulatedAnswer,
} from "./coast-fire-headline";
import { coastFireSentence } from "./coast-fire-sentence";
import { simulationRateTone } from "@/lib/config/simulation-bar";
import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";

/** A plan age as its year with every person's age; `label` is "2035 (Alex 48, Sam 44)". */
export type CoastFireWhen = PlanYear;

/** Baseline's run: its answer and setup notes, and once it ran, the plan's first row and
 *  people. */
export type CoastFireBaselineRun = {
  answer: {
    result: CoastFireResult | null;
    notes: string[];
    notConfigured?: ProjectionNotConfigured;
  };
  plan?: {
    asOf: { year: number; age: number };
    people: readonly PlanPerson[];
  };
};

/** The Simulation's cached run for the same input, or none. */
export type CoastFireRunPeek = {
  result:
    | (SimulatedAnswer & {
        successRate: number;
        stopNowSuccessRate: number;
        confidenceThreshold: number;
      })
    | null;
  computedAt: string | null;
  notConfigured?: SimulationNotConfigured;
};

type OwnAnswer = Pick<SimulatedAnswer, "status" | "coastFireAge" | "retired">;

export function coastFireReadingOf(
  { answer: baseline, plan }: CoastFireBaselineRun,
  peek: CoastFireRunPeek,
) {
  const run = peek.result;
  const whenOf = (age: number): CoastFireWhen => {
    // Both runs come from one prepared plan, so an age always has its first row.
    if (!plan) throw new Error(`Coast FIRE age ${age} has no plan first row`);
    return planYear(yearOfPlanAge(plan.asOf, age), plan.people);
  };
  const verdict = coastFireHeadline(
    baseline.result ?? undefined,
    run ?? undefined,
  );
  /** One run's own answer: its year, today, not reachable, or a retired plan passing or
   *  failing. */
  const answerOf = (own: OwnAnswer | null | undefined) => {
    const scenario = coastFireScenario(own);
    return typeof scenario === "number" ? whenOf(scenario) : scenario;
  };
  return {
    topic: "coastFire" as const,
    asOf: plan?.asOf ?? null,
    /** The plan's first year and everyone's age then: what a "today" answer means. */
    today: plan ? planYear(plan.asOf.year, plan.people) : null,
    baseline: baseline.result ?? {
      absent: "notConfigured" as const,
      why: baseline.notConfigured ?? null,
    },
    simulated: run
      ? {
          status: run.status,
          coastFireAge: run.coastFireAge,
          retired: run.retired,
          successRate: run.successRate,
          stopNowSuccessRate: run.stopNowSuccessRate,
          stopNowTone: stopNowTone(run.status, run.stopNowSuccessRate),
          confidenceThreshold: run.confidenceThreshold,
          ranAt: peek.computedAt,
        }
      : peek.notConfigured
        ? { absent: "notConfigured" as const, why: peek.notConfigured }
        : { absent: "notRun" as const },
    /** The headline weighs the Simulation once it has run, else Baseline's answer alone. */
    leads: run
      ? ("simulated" as const)
      : baseline.result
        ? ("baseline" as const)
        : ("none" as const),
    verdict,
    when: whenOfVerdict(verdict, whenOf),
    /** Baseline's own answer, before the Simulation weighs in. */
    baselineAnswer: answerOf(baseline.result),
    /** The Simulation's own answer, as the Coast FIRE choice and the simulated note show it. */
    simulatedAnswer: answerOf(run),
    stopTodayGap: coastFireStopTodayGap(run ?? undefined),
    sentence: coastFireSentence(verdict, (age) => whenOf(age).label),
    notes: baseline.notes,
  };
}

export type CoastFireReading = ReturnType<typeof coastFireReadingOf>;

/** The stop-today line's colour: green when the run passes (a rate can reach the bar while
 *  the first-year need fails), else amber or red by the rate, never green. */
function stopNowTone(
  status: SimulatedAnswer["status"],
  rate: number,
): "green" | "amber" | "red" {
  if (status === "already_coast") return "green";
  return simulationRateTone(rate) === "red" ? "red" : "amber";
}

function whenOfVerdict(
  verdict: CoastFireHeadline,
  whenOf: (age: number) => CoastFireWhen,
): CoastFireWhen | "today" | null {
  switch (verdict.kind) {
    case "already":
      return "today";
    case "baseline":
      if (verdict.answer === "retiredPlanHolds") return null;
      return verdict.answer === "already" ? "today" : whenOf(verdict.answer);
    case "age":
    case "stopTodayFails":
      return whenOf(verdict.age);
    case "retiredPlanHolds":
    case "notReachable":
    case "none":
      return null;
  }
}
