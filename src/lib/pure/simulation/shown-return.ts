import {
  blendedReturnStats,
  buildCorrelationMatrix,
  type GlidePathEntry,
} from "./random";
import { centredReturnScales, centredStats } from "./return-centre";
import { clampInflationRate } from "./inflation-rate";

/**
 * The blended return a trial draws at `age`, as the Simulation card shows it: the mix's stats with
 * the plan's own inflation, and after the centre line's scale when centred.
 */
export function shownReturnStats(args: {
  age: number;
  assetClasses: Parameters<typeof blendedReturnStats>[0];
  correlations: Parameters<typeof buildCorrelationMatrix>[1];
  glidePath: GlidePathEntry[];
  /** The run's centre line; absent when uncentred. */
  centreRates?: readonly { label: string; rate: number }[];
  /** The plan's own inflation rate. */
  inflationRate: number;
}): { expectedReturn: number; volatility: number } {
  const correlationMatrix = buildCorrelationMatrix(
    args.assetClasses,
    args.correlations,
  );
  const mix = blendedReturnStats(
    args.assetClasses,
    correlationMatrix,
    args.glidePath,
    args.age,
  )!;
  const inflation = clampInflationRate(args.inflationRate);
  if (!args.centreRates) return centredStats(mix, 1, inflation);
  const [scale] = centredReturnScales({
    ...args,
    ages: [args.age],
    correlationMatrix,
    returnRates: args.centreRates,
  });
  return centredStats(mix, scale!, inflation);
}
