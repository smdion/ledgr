/** A Simulation run's growth at today's age, as the screen shows it: the mix and each class's
 *  return, what a trial draws, and where the class figures come from. */
import {
  geometricMean,
  interpolateAllocations,
} from "@/lib/pure/simulation/random";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import { lifetimeMedianRate } from "@/lib/pure/simulation/lifetime-rate";
import {
  planEndAge,
  type PlanAges,
} from "@/lib/pure/household/household-timeline";
import { classFigures, correlationSources } from "./class-figures";
import { returnsOf, type GrowthModel } from "./growth-model";
import {
  withCompoundedReturn,
  type AssetClassOverride,
} from "./household-assumptions";
import { clampInflationRate } from "@/lib/pure/simulation/inflation-rate";

type Rates = readonly { label: string; rate: number }[];

/** `assetClasses` as the trials draw them; the plan's `inflationRate`, which the trials' draws
 *  include. */
export function growthToday(
  model: GrowthModel,
  run: {
    age: number;
    assetClasses: GrowthModel["assetClasses"];
    centreRates: Rates | undefined;
    plan: PlanAges & { inflationRate: number };
    overrides: readonly AssetClassOverride[] | undefined;
  },
) {
  const { age, assetClasses, centreRates, overrides } = run;
  const inflationRate = clampInflationRate(run.plan.inflationRate);
  const currentAllocation = interpolateAllocations(model.mix, age);
  // A configured run is never null.
  const shown = shownReturnStats({
    age,
    assetClasses,
    correlations: model.correlations,
    glidePath: model.mix,
    centreRates,
    inflationRate,
  });
  return {
    assetClasses: assetClasses.map((c) =>
      withCompoundedReturn(c, inflationRate),
    ),
    currentAllocation,
    /** What a typical run compounds at from this age to the plan's last year. */
    lifetimeMedianRate: lifetimeMedianRate({
      fromAge: age,
      toAge: planEndAge(run.plan),
      assetClasses,
      correlations: model.correlations,
      glidePath: model.mix,
      centreRates,
      inflationRate,
    }),
    /** The profile's Returns pick, and why this run doesn't take it. */
    returns: returnsOf(model),
    blendedReturn: shown.expectedReturn,
    blendedMedianRate: geometricMean(shown.expectedReturn, shown.volatility),
    blendedVol: shown.volatility,
    ...classFigures(model, overrides),
    correlationSources: correlationSources(
      model.sourcedCorrelations,
      model.dbAssetClasses,
    ),
  };
}
