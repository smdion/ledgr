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
import { planAgeLabel, yearOfPlanAge } from "@/lib/pure/household/plan-age";
import type { SimulationNotConfigured } from "@/lib/pure/simulation/not-configured";

/** A plan age as its year and whose age it is; `label` is "2035 (Alex, 48)". */
export type CoastFireWhen = {
  year: number;
  person: string | null;
  age: number;
  label: string;
};

/** Baseline's run: its answer and setup notes, and the plan's first row and primary person. */
export type CoastFireBaselineRun = {
  answer: {
    result: CoastFireResult | null;
    notes: string[];
    notConfigured?: "no_return_rate";
  };
  asOf?: { year: number; age: number };
  person?: string;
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
  { answer: baseline, asOf, person }: CoastFireBaselineRun,
  peek: CoastFireRunPeek,
) {
  const run = peek.result;
  const whenOf = (age: number): CoastFireWhen => {
    // Both runs come from one prepared plan, so an age always has its first row.
    if (!asOf) throw new Error(`Coast FIRE age ${age} has no plan first row`);
    return {
      year: yearOfPlanAge(asOf, age),
      person: person ?? null,
      age,
      label: planAgeLabel(asOf, person, age),
    };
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
    asOf: asOf ?? null,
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
    /** The Simulation's own answer, as the Scenario tab and the simulated note show it. */
    simulatedAnswer: answerOf(run),
    stopTodayGap: coastFireStopTodayGap(run ?? undefined),
    sentence: coastFireSentence(verdict, (age) => whenOf(age).label),
    notes: baseline.notes,
  };
}

export type CoastFireReading = ReturnType<typeof coastFireReadingOf>;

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
