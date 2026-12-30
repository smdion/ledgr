/** The yearly rate a mix grows at: what a typical Simulation run on it compounds at, the plan's own
 *  inflation included. The plan grows at these rates and the Simulation's draws swing around them. */
import { clampInflationRate, withInflation } from "./inflation-rate";
import type { ReturnBand } from "./return-rate-breakpoints";
import {
  buildCorrelationMatrix,
  interpolateAllocations,
  portfolioMedianRate,
  type GlidePathEntry,
  type WeightedAssetClass,
} from "./random";

/** The mix's rate at each age from 0 to `toAge`, as breakpoints: one row each time it changes. */
export function mixRateLine(args: {
  assetClasses: readonly WeightedAssetClass[];
  correlations: Parameters<typeof buildCorrelationMatrix>[1];
  glidePath: GlidePathEntry[];
  /** The plan's own inflation rate; the classes' returns are above inflation. */
  inflationRate: number;
  toAge: number;
}): ReturnBand[] {
  const { assetClasses, glidePath } = args;
  const correlations = buildCorrelationMatrix(assetClasses, args.correlations);
  const inflation = clampInflationRate(args.inflationRate);
  const bands: ReturnBand[] = [];
  for (let age = 0; age <= args.toAge; age++) {
    const aboveInflation = portfolioMedianRate(
      assetClasses,
      correlations,
      interpolateAllocations(glidePath, age),
    );
    const rate = withInflation(aboveInflation, inflation);
    if (bands.at(-1)?.rate !== rate) bands.push({ age, rate });
  }
  return bands;
}
