// The Coast FIRE card's and Scenario group's labels and help, apart from the display-labels
// index so the pages that read other retirement labels don't bundle them.
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  FIXED_RETURN_PLAN,
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
  THE_FIXED_RETURN_PLAN,
} from "./retirement-projection";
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

/** The Coast FIRE Simulation run's words: the card before and after the run, the first Scenario
 *  button's label, and why Coast FIRE (Today) is off (today, or retired). */
export const COAST_FIRE_RUN_LABELS = {
  /** The Scenario group's first button: the Projection as configured. */
  fixedReturnScenario: FIXED_RETURN_PLAN,
  /** The card's headline while stopping today fails and no shortfall figure is shown. */
  stopTodayOnVariance: `Stopping today fails on real variance, not ${THE_FIXED_RETURN_PLAN}'s math`,
  /** The card's help on the two answers it weighs. */
  answersHelp: (): string[] => {
    const trials = DEFAULT_SIMULATION.coastFireTrials.toLocaleString();
    return [
      `Headline combines ${THE_FIXED_RETURN_PLAN}'s answer and the Simulation's (90% confidence across ${trials} random market outcomes), and shows 'Already ✓' only when both agree. Before the Simulation runs, it is ${THE_FIXED_RETURN_PLAN}'s alone, and says so.`,
      `${FIXED_RETURN_PLAN} uses expected returns every year, so it can't catch a case that breaks only when returns vary. The Simulation can.`,
    ];
  },
  /** The card's headline when every answer passes: stopping today, or a retiree's plan. */
  passing: {
    already: "Already ✓",
    retiredPlanHolds: `${RETIRED_PLAN_HOLDS} ✓`,
  },
  notRun: SIMULATION_RUN_LABELS.notRun,
  run: "Run",
  lastRun: (ago: string) => `${SIMULATION_RUN_LABELS.lastRun} ${ago}`,
  scenario: (run: CoastFireScenarioRun, ageLabel: (age: number) => string) =>
    run === "today"
      ? "Coast FIRE today"
      : run === "retiredPlanHolds"
        ? "Coast FIRE: plan passes"
        : run === "retiredPlanFails"
          ? "Coast FIRE: plan doesn't pass"
          : run === "unreachable"
            ? "Coast FIRE: not reachable"
            : run === null
              ? "Coast FIRE"
              : `Coast FIRE ${ageLabel(run)}`,
  /** Why Coast FIRE (Today) is off when it draws Coast FIRE's scenario; undefined when not. */
  todaySameScenario: (run: CoastFireScenarioRun): string | undefined =>
    run === "today"
      ? "The same scenario as Coast FIRE: the simulation says you can stop contributing today."
      : run === "retiredPlanHolds" || run === "retiredPlanFails"
        ? "The same scenario as Coast FIRE: you're retired, so there are no contributions to stop."
        : undefined,
} as const;

/** The Scenario group's help, one line per button; Coast FIRE's says whether it is available. */
export const scenarioHelpLines = (coastFireAvailable: boolean): string[] => [
  `${FIXED_RETURN_PLAN}: your projection as configured, with contributions continuing through retirement.`,
  coastFireAvailable
    ? `Coast FIRE: contributions zeroed from the earliest year that still passes. Once the simulation has run, this button names the simulation's own answer. The Coast FIRE card can show a later year, since it also weighs ${THE_FIXED_RETURN_PLAN}'s answer.`
    : "Coast FIRE: contributions zeroed from your Coast FIRE year on — the earliest year that still passes. Not yet available.",
  "Coast FIRE (Today): the SAME idea, but stopping right now instead of at the earliest passing age. Use this to see exactly what breaks (and when) if you stopped contributing today — often a shortfall in the years before 59½, which the passing-age view won't show since it's built to avoid it. When the simulation says you can stop today, or you're retired, it is the same scenario as Coast FIRE, so this button is off.",
  'Coast FIRE (Custom): check any age you pick, not just the earliest passing one or today — pick an age and press "Check this age" to see whether it passes.',
  `Initial Rate: an alternate simulation where year 1's spending is set from your Initial Withdrawal Rate setting × starting balance instead of your stated budget or the amount you set — your budget is ignored entirely for the starting point. Every year after that still runs your ACTIVE strategy's own ongoing rules (guardrails, decline schedule, etc.) unchanged — this only changes where the number starts, not how it evolves. Computed on demand when you pick it, so the first switch takes a few seconds. Coast FIRE's simulation runs in the background only with Settings' "Always prefetch Coast FIRE simulations" on.`,
];
