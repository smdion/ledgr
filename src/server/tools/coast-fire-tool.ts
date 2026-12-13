/** The chat's Coast FIRE tool: the one Coast FIRE reading the Retirement page words, for the
 *  saved plan, passed through with each figure's meaning. It never runs the Simulation. */
import { z } from "zod/v4";
import { COAST_FIRE_SENTENCES } from "@/lib/config/display-labels/coast-fire-sentences";
import type {
  CoastFireReading,
  CoastFireWhen,
} from "@/lib/pure/retirement/coast-fire-reading";
import { figure, RATES } from "./figures";
import { LABEL_LIMIT, NOTE_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";
import {
  COAST_MEANINGS as C,
  notReady,
  SIMULATION_MEANINGS as S,
} from "./retirement-meanings";

/** A stop year with whose age it is, or "today". */
function whenOf(when: CoastFireWhen | "today") {
  if (when === "today") return "today" as const;
  return {
    year: figure(when.year, C.stopYear),
    person: when.person === null ? null : untrusted(when.person, LABEL_LIMIT),
    age: figure(when.age, C.age),
  };
}

/** One run's own answer: a stop year, "today", "unreachable", or for a retired household
 *  (nothing left to stop) "retiredPlanHolds" or "retiredPlanFails". */
function answerOf(
  answer: CoastFireReading["simulatedAnswer"],
  retired: boolean,
) {
  if (retired && answer === "today") return "retiredPlanHolds" as const;
  return answer === null || typeof answer === "string"
    ? answer
    : whenOf(answer);
}

const isRetired = ({ baseline }: CoastFireReading) =>
  !("absent" in baseline) && baseline.retired;

/** Baseline's answer at fixed returns, with the figures of its Coast FIRE run when it has one. */
function baselineOf(reading: CoastFireReading) {
  const { baseline, baselineAnswer } = reading;
  if ("absent" in baseline) return baseline;
  const answer = answerOf(baselineAnswer, baseline.retired);
  // Not reachable: no run stops contributions, so there are no figures to give.
  if (baseline.status === "unreachable" && !baseline.retired) return { answer };
  return {
    answer,
    sustainableWithdrawal: figure(
      baseline.sustainableWithdrawalToday,
      C.sustainableWithdrawal,
    ),
    spendingAtRetirement: figure(
      baseline.projectedExpensesAtRetirementToday,
      C.spending,
    ),
    retirementBalanceAtEnd: figure(
      baseline.endRetirementBalanceToday,
      C.balanceAtEnd,
    ),
  };
}

/** The Simulation's last run for the saved plan: its own answer and rates, or why there's none. */
function simulationOf({ simulated, simulatedAnswer }: CoastFireReading) {
  if ("absent" in simulated)
    return simulated.absent === "notRun"
      ? { absent: "notRun" as const, says: COAST_FIRE_SENTENCES.notRun }
      : simulated;
  const { retired, status } = simulated;
  // A stop year's rate exists only when the run found one; retired, nothing is left to stop.
  const stops = !retired && status !== "unreachable";
  return {
    answer: answerOf(simulatedAnswer, retired),
    ...(stops && {
      successRate: figure(simulated.successRate, C.successRate),
    }),
    ...(!retired && {
      stopNowSuccessRate: figure(
        simulated.stopNowSuccessRate,
        C.stopNowSuccessRate,
      ),
    }),
    bar: figure(simulated.confidenceThreshold, S.bar),
    ranAt: figure(simulated.ranAt, S.ranAt),
  };
}

export const coastFire = defineTool({
  name: "coast_fire",
  description:
    "Call this for Coast FIRE: the Retirement page's Coast FIRE answer for today's saved plan. Lead with `pageSays`, the page's own words, and never state a verdict it doesn't. `leads` says which answer the page puts first; `when` is the year everyone's contributions could stop, with whose age it is (or today). `baseline` (fixed returns) and `simulation` (the last Simulation run; never started here) each give their own answer. Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.readings.getCoastFire",
  // No input: the server builds the saved plan's.
  args: () => undefined,
  shape: (reading) => {
    const notes = untrustedAll(reading.notes);
    if (reading.leads === "none") {
      const { baseline } = reading;
      const why = "absent" in baseline ? baseline.why : null;
      return { ...notReady(why), notes };
    }
    // Retired, nothing is left to stop, so stopping today has no shortfall to explain.
    const gap = isRetired(reading) ? null : reading.stopTodayGap;
    return {
      ready: true as const,
      rates: RATES,
      pageSays: untrusted(reading.sentence, NOTE_LIMIT),
      leads: reading.leads,
      verdict: reading.verdict.kind,
      when:
        reading.when === null || isRetired(reading)
          ? null
          : whenOf(reading.when),
      baseline: baselineOf(reading),
      simulation: simulationOf(reading),
      stopTodayShortfall: gap && {
        shareOfTrials: figure(gap.rate, C.stopTodayShortRate),
        medianToday: figure(gap.shortfallToday, C.stopTodayShortfall),
      },
      notes,
    };
  },
});
