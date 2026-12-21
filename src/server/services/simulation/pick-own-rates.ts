/** The yearly rates a pick grows at when they are its own (Money Guy), as its screen says them:
 *  the published rule, its source, its rate today, and what its mix alone would grow at. */
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import { ownRatesSource } from "@/lib/config/display-labels/growth";
import type { PickOwnRates } from "@/lib/config/growth-model.schema";
import {
  planWithdrawalsStartAge,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import { ruleRateAtAge } from "@/lib/pure/simulation/growth-rule";
import { geometricMean } from "@/lib/pure/simulation/random";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import { classFigures } from "./class-figures";
import type { GrowthModel } from "./growth-model";

/** What a run on the pick's mix compounds at when nothing centres it. */
function mixRateAt(model: GrowthModel, age: number): number {
  const { expectedReturn, volatility } = shownReturnStats({
    age,
    assetClasses: model.assetClasses,
    correlations: model.correlations,
    glidePath: model.mix,
  });
  return geometricMean(expectedReturn, volatility);
}

export function pickOwnRates(
  model: GrowthModel,
  plan: PlanYears | null,
): PickOwnRates | undefined {
  if (GLIDE_PATH_PICKS[model.glidePath].growsAt !== "rule") return undefined;
  const { startAge, startRate, endRate } = model.rule;
  const retirementAge = plan && planWithdrawalsStartAge(plan);
  return {
    source: ownRatesSource(shippedGrowthRates()),
    startAge,
    startRate,
    endRate,
    today:
      plan && retirementAge !== null
        ? {
            age: plan.currentAge,
            retirementAge,
            rate: ruleRateAtAge(model.rule, retirementAge, plan.currentAge),
            mixRates: model.notConfigured
              ? null
              : {
                  now: mixRateAt(model, plan.currentAge),
                  atRetirement: mixRateAt(model, retirementAge),
                },
          }
        : null,
    onForecasts: classFigures(model).classFigures.own.length === 0,
  };
}
