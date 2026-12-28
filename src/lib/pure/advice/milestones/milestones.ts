/** Milestones: the one place financial rules and milestones are judged (`evaluateMilestones()`),
 *  for every surface. Pure, on the household's figures; thresholds in `lib/config/milestones.ts`,
 *  wording in `milestone-definitions.ts`. Reached dates from history, expected from the projection. */
import {
  FIDELITY_CHECKPOINTS,
  FOO_LAST_STEP,
  MONEY_GUY_CHECKPOINTS,
} from "@/lib/config/milestones";
import { checkpointBalance } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";
import {
  wealthFormula,
  checkpoints,
} from "@/lib/pure/advice/milestones/wealth";
import {
  savingsRate,
  studentLoans,
  alwaysBuying,
  saveRaises,
  emergencyFund,
  pfRetirementRate,
  carRule,
} from "@/lib/pure/advice/milestones/habits";
import { fundCosts, investing } from "@/lib/pure/advice/milestones/investing";
import { megaBackdoor } from "@/lib/pure/advice/milestones/mega-backdoor";
import { goalHorizon } from "@/lib/pure/advice/milestones/goal-horizon";
import { customGoal } from "@/lib/pure/advice/milestones/custom-goals";
import { journey } from "@/lib/pure/advice/milestones/journey";
import { foo } from "@/lib/pure/advice/milestones/financial-order-of-operations";
import { protection, housing } from "@/lib/pure/advice/milestones/housing";
import { isOpenFooStep } from "@/lib/pure/advice/recommendations";

export * from "@/lib/pure/advice/milestones/milestones.types";

/** Judge every milestone. Empty when there's no history yet. */
export function evaluateMilestones(input: MilestoneInput): MilestoneResult[] {
  const now = input.years[input.years.length - 1];
  if (!now) return [];
  const savings = savingsRate(input);
  const efund = emergencyFund("emergencyFund", input);
  const fooSteps = foo(input, now, savings, efund);
  return [
    ...journey(input, now),
    ...input.customGoals.map((g) => customGoal(g, input, now)),
    ...fooSteps,
    wealthFormula(input, now),
    input.checkpointSource === "moneyGuy"
      ? checkpoints(
          "moneyGuyCheckpoints",
          MONEY_GUY_CHECKPOINTS,
          input,
          now,
          (y) => checkpointBalance("moneyGuy", y),
        )
      : checkpoints(
          "fidelityCheckpoints",
          FIDELITY_CHECKPOINTS,
          input,
          now,
          (y) => checkpointBalance("fidelity", y),
        ),
    input.savingsTargetSource === "personalFinance"
      ? pfRetirementRate(input)
      : savings,
    saveRaises(input),
    alwaysBuying(input),
    megaBackdoor(input),
    goalHorizon(input),
    efund,
    protection(input, now),
    ...housing(input, now, currentFooStep(fooSteps)),
    carRule(input, now),
    studentLoans(input),
    ...investing(input),
    fundCosts(input),
  ];
}

/** The FOO step you're on: the first open one (isOpenFooStep); null once every step is done. */
export function currentFooStep(
  results: readonly MilestoneResult[],
): number | null {
  for (let step = 1; step <= FOO_LAST_STEP; step++) {
    const r = results.find((x) => x.id === `foo${step}`);
    if (r && isOpenFooStep(r)) return step;
  }
  return null;
}

/** Reached milestones in date order. */
export function milestoneTimeline(
  results: readonly MilestoneResult[],
): { year: number; label: string; id: string }[] {
  return results
    .flatMap((r) => r.achievements.map((a) => ({ ...a, id: r.id })))
    .sort((a, b) => a.year - b.year || a.label.localeCompare(b.label));
}

/** The unreached milestones you're closest to (journey, your goals, wealth). */
export function nextUpMilestones(
  results: readonly MilestoneResult[],
  count = 2,
): MilestoneResult[] {
  return results
    .filter(
      (r) =>
        (r.group === "journey" ||
          r.group === "custom" ||
          r.group === "wealth") &&
        r.status !== "reached" &&
        r.progress !== null &&
        r.progress < 1,
    )
    .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))
    .slice(0, count);
}

/** Last finalized year next to now, for the "since last year" line. */
export function sinceLastYear(years: readonly MilestoneYear[]): {
  fromYear: number;
  netWorth: [number, number];
  liquidMultiple: [number, number] | null;
  wealthScore: [number, number] | null;
} | null {
  const now = years[years.length - 1];
  const before = [...years].reverse().find((y) => !y.isCurrent && y !== now);
  if (!now || !before) return null;
  const mult = (y: MilestoneYear) =>
    y.grossIncome ? y.liquid / y.grossIncome : null;
  const both = (a: number | null, b: number | null): [number, number] | null =>
    a !== null && b !== null ? [a, b] : null;
  return {
    fromYear: before.year,
    netWorth: [before.netWorth, now.netWorth],
    liquidMultiple: both(mult(before), mult(now)),
    wealthScore: both(before.wealthScore, now.wealthScore),
  };
}
