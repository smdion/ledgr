// The Coast FIRE card's and Stop saving group's labels and help, apart from the display-labels
// index so the pages that read other retirement labels don't bundle them.
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import {
  COAST_FIRE_ALREADY,
  FIXED_RETURN_PLAN,
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";
import { FIRST_YEAR_WITHDRAWAL_LABEL } from "./withdrawal";
import { RETIREMENT_AUTO_RUN_LABELS } from "./retirement-auto-run";
import { SIMULATION_RUN_FIELD_NAMES } from "./simulation-run-settings";
import { SIMULATION_RUN_LABELS } from "./simulation-runs";

/** The Coast FIRE scenario the Simulation's own answer draws: its age, today, not reachable,
 *  a retired plan passing or failing, or null before the run. The card's headline can differ. */
export type CoastFireScenarioRun =
  | number
  | "today"
  | "retiredPlanHolds"
  | "retiredPlanFails"
  | "unreachable"
  | null;

/** Why the card's Coast FIRE answer is not reachable. */
export const COAST_FIRE_UNREACHABLE_WHY = {
  retiredPlanFails: `${RETIRED_PLAN_FAILS}.`,
  needsContributions: "Needs contributions through retirement.",
  simulatedFails: `${FIXED_RETURN_PLAN} says reachable but simulated outcomes fail.`,
} as const;

export type CoastFireUnreachableWhy = keyof typeof COAST_FIRE_UNREACHABLE_WHY;

/** The Coast FIRE Simulation run's words: the card before and after the run, the Stop saving
 *  buttons' labels, and why Today is off (the same answer, or retired). */
export const COAST_FIRE_RUN_LABELS = {
  /** The Stop saving group's label. */
  stopSavingGroup: "Stop saving",
  /** The group's first button: keep saving until retirement; a retired household has none. */
  stopAtRetirement: (retired: boolean) =>
    retired ? "Already retired" : "At retirement",
  stopToday: "Today",
  /** The card's detail lines, each leading its simulated rate: the found year first, then
   *  today's (a retiree's reads "Retired, success rate"). */
  rateLeads: {
    year: (label: string) => `Stopping in ${label}: `,
    today: "Stopping today: ",
    retired: "Retired, success rate: ",
  },
  stopAtPickedAge: "At an age I pick",
  /** The card's two lines under a headline: the first-year withdrawal of the Coast FIRE run
   *  (coast-fire.ts resultFrom, not the plan's own run), then spending. */
  firstYear: {
    draw: (amount: number) =>
      `${formatCurrency(amount)} ${FIRST_YEAR_WITHDRAWAL_LABEL.toLowerCase()}`,
    spending: (amount: number) => `vs ${formatCurrency(amount)} spending`,
  },
  /** The card's headline while stopping today fails and no shortfall figure is shown. */
  stopTodayOnVariance: `Stopping today fails on real variance, not ${THE_FIXED_RETURN_PLAN}'s math`,
  /** The card's help on the two answers it weighs, at the saved Trials. */
  answersHelp: (trials: number): string[] => [
    `Headline combines ${THE_FIXED_RETURN_PLAN}'s answer and the Simulation's. The Simulation's needs a 90% success rate across ${trials.toLocaleString()} random market outcomes (the ${SIMULATION_RUN_FIELD_NAMES.numTrials} setting). It shows '${COAST_FIRE_ALREADY}' only when both agree. Before the Simulation runs, it is ${THE_FIXED_RETURN_PLAN}'s alone, and says so.`,
    `${FIXED_RETURN_PLAN} uses expected returns every year, so it can't catch a case that breaks only when returns vary. The Simulation can.`,
  ],
  /** The card's headline when every answer passes: stopping today, or a retiree's plan. */
  passing: {
    already: `${COAST_FIRE_ALREADY} ✓`,
    retiredPlanHolds: `${RETIRED_PLAN_HOLDS} ✓`,
  },
  notRun: SIMULATION_RUN_LABELS.notRun,
  run: "Run",
  lastRun: (ago: string) => `${SIMULATION_RUN_LABELS.lastRun} ${ago}`,
  scenario: (run: CoastFireScenarioRun, ageLabel: (age: number) => string) =>
    run === "today"
      ? "Today · Coast FIRE"
      : run === "retiredPlanHolds"
        ? RETIRED_PLAN_HOLDS
        : run === "retiredPlanFails"
          ? RETIRED_PLAN_FAILS
          : run === "unreachable"
            ? "No age works · Coast FIRE"
            : run === null
              ? "As early as possible (Coast FIRE)"
              : `In ${ageLabel(run)} · Coast FIRE`,
  /** Why Today is off: the household is retired (known before any run), or the Coast FIRE
   *  choice already shows its answer; undefined when it is on. */
  todayOff: (
    run: CoastFireScenarioRun,
    retired: boolean,
  ): string | undefined =>
    run === "today"
      ? "The same as the Coast FIRE choice: the Simulation says you can stop saving today."
      : retired || run === "retiredPlanHolds" || run === "retiredPlanFails"
        ? "You're already retired, so there is no saving to stop."
        : undefined,
} as const;

/** The Recalculating banner's words for a run in flight: a Coast FIRE run names the stop it
 *  checks (`when`, the year with whose age) and, in a search, its step of about how many. */
export function simulationProgressText(
  progress: {
    done: number;
    total: number;
    step?: { age: number; step: number; steps: number };
  },
  when: (age: number) => string,
): string {
  const { done, total, step } = progress;
  const trials = `${done.toLocaleString()} / ${total.toLocaleString()} trials (${formatPercent(safeDivide(done, total, 0), 0)})`;
  if (!step) return `Running simulation… ${trials}`;
  const of = Math.max(step.step, step.steps);
  return of > 1
    ? `Coast FIRE: checking ${when(step.age)}, step ${step.step} of about ${of}… ${trials}`
    : `Coast FIRE: checking ${when(step.age)}… ${trials}`;
}

/** The Stop saving group's help, one line per button, then one on what each shows; Coast FIRE's says whether it is available. */
export const scenarioHelpLines = (coastFireAvailable: boolean): string[] => [
  "At retirement: you keep saving until you retire.",
  coastFireAvailable
    ? `As early as possible (Coast FIRE): you stop saving at the earliest age that still passes. Once the Simulation has run, the button names the Simulation's own age. The Coast FIRE card can show a later age, since it also weighs ${THE_FIXED_RETURN_PLAN}'s answer. This Simulation runs when you pick it, and runs each time you open Retirement only with Settings' "${RETIREMENT_AUTO_RUN_LABELS.coastFireSimulation.name}" on.`
    : "As early as possible (Coast FIRE): you stop saving at the earliest age that still passes. Not yet available.",
  "Today: you stop saving now. It shows what breaks, and when, if you stopped today, often a shortfall before 59½. It is off when the Simulation says you can stop today, or you are retired.",
  'At an age I pick: type the primary person\'s age and press "Check this age". The Simulation runs for that age when you press it.',
  "Each choice shows the fixed-return line and the Simulation once it has run.",
];
