/** The chat's Coast FIRE tool: the one Coast FIRE reading the Retirement page words, for the
 *  saved plan, passed through with each figure's meaning. It never runs the Simulation. */
import { z } from "zod/v4";
import { COAST_FIRE_SENTENCES } from "@/lib/config/display-labels/coast-fire-sentences";
import type {
  CoastFireReading,
  CoastFireWhen,
} from "@/lib/pure/retirement/coast-fire-reading";
import { COAST_MEANINGS as C } from "@/server/readings/meanings/coast-fire";
import { notReady } from "@/server/readings/meanings/retirement-projection";
import { SIMULATION_MEANINGS as S } from "@/server/readings/meanings/simulation";
import { figure, planYearFigure, RATES } from "./figures";
import { NOTE_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";

type Today = CoastFireReading["today"];

/** A stop year with every person's age then; today, with its year and ages. */
function whenOf(when: CoastFireWhen | "today", today: Today) {
  if (when === "today")
    return {
      stops: "today" as const,
      ...(today && planYearFigure(today, C.todayYear)),
    };
  return planYearFigure(when, C.stopYear);
}

/** One run's own answer: a stop year, today, "unreachable", or for a retired household
 *  (nothing left to stop) "retiredPlanHolds" or "retiredPlanFails". */
function answerOf(answer: CoastFireReading["simulatedAnswer"], today: Today) {
  return answer === null || (typeof answer === "string" && answer !== "today")
    ? answer
    : whenOf(answer, today);
}

/** Baseline's answer at fixed returns, with the figures of its Coast FIRE run when it has one. */
function baselineOf(reading: CoastFireReading) {
  const { baseline, baselineAnswer } = reading;
  if ("absent" in baseline) return baseline;
  const answer = answerOf(baselineAnswer, reading.today);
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
function simulationOf({ simulated, simulatedAnswer, today }: CoastFireReading) {
  if ("absent" in simulated)
    return simulated.absent === "notRun"
      ? { absent: "notRun" as const, says: COAST_FIRE_SENTENCES.notRun }
      : simulated;
  const { retired, status } = simulated;
  // A stop year's rate exists only when the run found one; retired, nothing is left to stop.
  const stops = !retired && status !== "unreachable";
  return {
    answer: answerOf(simulatedAnswer, today),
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
    "Call this for Coast FIRE: the Retirement page's Coast FIRE answer for today's saved plan. Lead with `pageSays`, the page's own words, and never state a verdict it doesn't. `leads` says which answer the page puts first; `when` is the year everyone's contributions could stop (or today), with every person's age that year; `written` is that year as the page writes it. `baseline` (the fixed-return plan) and `simulation` (the last Simulation run; never started here) each give their own answer. Each figure carries its meaning in `means`.",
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
    const gap = reading.stopTodayGap;
    return {
      ready: true as const,
      rates: RATES,
      pageSays: untrusted(reading.sentence, NOTE_LIMIT),
      leads: reading.leads,
      verdict: reading.verdict.kind,
      when: reading.when === null ? null : whenOf(reading.when, reading.today),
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
