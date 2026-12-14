import {
  planEndAge,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import {
  buildCorrelationMatrix,
  interpolateAllocations,
  portfolioMedianRate,
  type GlidePathEntry,
  type WeightedAssetClass,
} from "./random";

/** Each plan age's median compounding rate of the mix the glide path holds then. */
export function medianReturnRates(
  plan: PlanYears,
  glidePath: GlidePathEntry[],
  assetClasses: readonly WeightedAssetClass[],
  correlations: Parameters<typeof buildCorrelationMatrix>[1],
): { label: string; rate: number }[] {
  const matrix = buildCorrelationMatrix(assetClasses, correlations);
  const rates: { label: string; rate: number }[] = [];
  for (let a = plan.currentAge; a <= planEndAge(plan); a++) {
    const allocations = interpolateAllocations(glidePath, a);
    rates.push({
      label: `Age ${a}`,
      rate: portfolioMedianRate(assetClasses, matrix, allocations),
    });
  }
  return rates;
}
