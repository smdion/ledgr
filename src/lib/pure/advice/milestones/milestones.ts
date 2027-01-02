/** Milestones: the one place financial rules and milestones are judged (`evaluateMilestones()`),
 *  for every surface. Pure, on the household's figures; thresholds in `lib/config/milestones.ts`,
 *  wording in `milestone-definitions.ts`. Reached dates from history, expected from the projection. */
import {
  FIDELITY_CHECKPOINTS,
  MONEY_GUY_CHECKPOINTS,
} from "@/lib/config/milestones";
import { checkpointBalance } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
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
import {
  currentFooStep,
  foo,
} from "@/lib/pure/advice/milestones/financial-order-of-operations";
import { protection, housing } from "@/lib/pure/advice/milestones/housing";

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
