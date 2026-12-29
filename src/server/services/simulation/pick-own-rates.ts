/** The rate a pick grows at when it is its own (Money Guy), as its screen says it: the published
 *  rule, its source, the plan's rate, and what its mix alone would grow at. */
import { ownRatesSource } from "@/lib/config/display-labels/growth";
import type { PickOwnRates } from "@/lib/config/growth-model.schema";
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import {
  compoundedMonthly,
  publishedRateAtAge,
} from "@/lib/pure/simulation/growth-rule";
import { geometricMean } from "@/lib/pure/simulation/random";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import type { ProfilePlan } from "@/server/services/profiles/plan-ages";
import { classFigures } from "./class-figures";
import { growsAtOwnRates, type GrowthModel } from "./growth-model";

/** What a run on the pick's mix compounds at when nothing centres it, with the plan's own
 *  inflation, as the published rate includes it. */
function mixRateAt(model: GrowthModel, age: number, inflationRate: number) {
  const { expectedReturn, volatility } = shownReturnStats({
    inflationRate,
    age,
    assetClasses: model.assetClasses,
    correlations: model.correlations,
    glidePath: model.mix,
  });
  return geometricMean(expectedReturn, volatility);
}

export function pickOwnRates(
  model: GrowthModel,
  plan: ProfilePlan | null,
): PickOwnRates | undefined {
  if (!growsAtOwnRates(model.growthChoice)) return undefined;
  const rule = shippedGrowthRates();
  const { startAge, startRate, endAge, endRate } = rule;
  const retirementAge = plan && planWithdrawalsStartAge(plan);
  const rate = plan && publishedRateAtAge(rule, plan.currentAge);
  return {
    source: ownRatesSource(rule),
    startAge,
    startRate,
    endAge,
    endRate,
    today:
      plan && retirementAge !== null && rate !== null
        ? {
            age: plan.currentAge,
            retirementAge,
            rate,
            growsInAYear: compoundedMonthly(rate),
            mixRates: model.notConfigured
              ? null
              : {
                  now: mixRateAt(model, plan.currentAge, plan.inflationRate),
                  atRetirement: mixRateAt(
                    model,
                    retirementAge,
                    plan.inflationRate,
                  ),
                },
          }
        : null,
    onForecasts: classFigures(model).classFigures.own.length === 0,
  };
}
