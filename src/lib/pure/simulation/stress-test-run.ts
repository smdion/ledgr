/** The stress test: the projection re-run with the plan's growth rates moved down and up. */
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import { inputDeflator } from "./run-prices";
import { fixedNestEggAtRetirement } from "@/lib/pure/retirement/nest-egg-reading";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";
import { calculateProjection } from "@/lib/pure/engine";
import { getStressTestScenarios, shiftGrowthRates } from "./stress-test";
import { roundToCents } from "@/lib/utils/math";

type ProjectionInput = Parameters<typeof calculateProjection>[0];

interface StressRun {
  /** The first retirement year's draw over the balance carried in; null when none spends. */
  firstYearRate: number | null;
  nestEggToday: number | null; // at retirement, at the plan's inflation; null: no row then
  sustainableWithdrawal: number;
  /** First age the plan falls short (assessPlan), null if it holds. */
  failureAge: number | null;
}

/** The plan run with every growth rate moved by `growthShift` (0: the plan itself). */
function runAtGrowthShift(
  engineInput: ProjectionInput,
  growthShift: number,
): StressRun {
  const result = calculateProjection({
    ...engineInput,
    returnRates: shiftGrowthRates(engineInput.returnRates, growthShift),
  });
  const nestEgg = fixedNestEggAtRetirement(
    result.projectionByYear,
    planWithdrawalsStartAge(engineInput),
    inputDeflator(engineInput),
  );
  return {
    firstYearRate: yearOneRate(result.projectionByYear),
    nestEggToday: nestEgg && roundToCents(nestEgg.today),
    sustainableWithdrawal: result.sustainableWithdrawal,
    failureAge: assessPlan(result).failureAge,
  };
}

/** The plan's own row (growth unmoved) and each stress row, each run on the plan's one engine
 *  input (the nest egg reading's) with only the growth rates replaced. */
export function runStressTestScenarios(engineInput: ProjectionInput): {
  plan: StressRun;
  scenarios: (ReturnType<typeof getStressTestScenarios>[number] & StressRun)[];
} {
  return {
    plan: runAtGrowthShift(engineInput, 0),
    scenarios: getStressTestScenarios().map((scenario) => ({
      ...scenario,
      ...runAtGrowthShift(engineInput, scenario.growthShift),
    })),
  };
}
