/** The stress test: the projection re-run with the plan's growth rates moved down and up. */

import { planRetirementAge } from "@/lib/pure/household/household-timeline";
import { fixedNestEggAtRetirement } from "@/lib/pure/retirement/nest-egg-reading";
import { gkAnchorRate } from "@/lib/pure/retirement/gk-anchor-rate";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { calculateProjection } from "@/lib/pure/engine";
import { getStressTestScenarios, shiftGrowthRates } from "./stress-test";
import { roundToCents } from "@/lib/utils/math";

type ProjectionInput = Parameters<typeof calculateProjection>[0];

interface StressTestRunInput {
  // Engine input subset, as buildEnginePayload exposes it; spread into calculateProjection with
  // overrides below, so it's cast at the call boundary.
  baseEngineInput: Omit<
    ProjectionInput,
    "decumulationDefaults" | "accumulationOverrides" | "decumulationOverrides"
  >;
  /** The household's saved "Changes by year" (resolved by the caller); omitted = none. */
  accumulationOverrides?: ProjectionInput["accumulationOverrides"];
  decumulationOverrides?: ProjectionInput["decumulationOverrides"];
  /** Built by the caller via `buildDecumulationDefaults` (the household's real routing,
   *  RMD/QCD, order and strategy). Every row runs it as it is. */
  decumulationDefaults: ProjectionInput["decumulationDefaults"];
}

interface StressTestScenarioResult {
  key: ReturnType<typeof getStressTestScenarios>[number]["key"];
  label: string;
  description: string;
  /** Added to every growth rate of the plan. */
  growthShift: number;
  /** The first retirement year's draw over the balance carried in; null when none spends. */
  firstYearRate: number | null;
  nestEggToday: number | null; // at retirement, at the plan's inflation; null: no row then
  sustainableWithdrawal: number;
  /** First age the plan falls short (assessPlan), null if it holds. */
  failureAge: number | null;
}

/** Runs each stress row against the plan: only the growth rates change. Inflation, pay and the
 *  withdrawal settings stay the plan's own, so the row differs from it by growth alone. */
export function runStressTestScenarios(
  input: StressTestRunInput,
): StressTestScenarioResult[] {
  const { baseEngineInput, decumulationDefaults } = input;

  return getStressTestScenarios().map((scenario) => {
    const result = calculateProjection({
      ...baseEngineInput,
      returnRates: shiftGrowthRates(
        baseEngineInput.returnRates,
        scenario.growthShift,
      ),
      decumulationDefaults,
      accumulationOverrides: input.accumulationOverrides ?? [],
      decumulationOverrides: input.decumulationOverrides ?? [],
    } as ProjectionInput);

    const nestEgg = fixedNestEggAtRetirement(
      result.projectionByYear,
      planRetirementAge(baseEngineInput),
      baseEngineInput.inflationRate,
    );
    return {
      key: scenario.key,
      label: scenario.label,
      description: scenario.description,
      growthShift: scenario.growthShift,
      firstYearRate: gkAnchorRate(result.projectionByYear),
      nestEggToday: nestEgg && roundToCents(nestEgg.today),
      sustainableWithdrawal: result.sustainableWithdrawal,
      failureAge: assessPlan(result).failureAge,
    };
  });
}
