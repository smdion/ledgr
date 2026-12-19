import {
  blendedReturnStats,
  buildCorrelationMatrix,
  type GlidePathEntry,
} from "./random";
import { centredReturnScales, centredStats } from "./return-centre";

/**
 * The blended return a trial draws at `age`, as the Simulation card shows it. Centred, that is
 * the mix's stats after the centre line's scale; otherwise the mix's own stats.
 */
export function shownReturnStats(args: {
  age: number;
  assetClasses: Parameters<typeof blendedReturnStats>[0];
  correlations: Parameters<typeof buildCorrelationMatrix>[1];
  glidePath: GlidePathEntry[];
  /** The run's centre line; absent when uncentred. */
  centreRates?: readonly { label: string; rate: number }[];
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
  if (!args.centreRates) return mix;
  const [scale] = centredReturnScales({
    ...args,
    ages: [args.age],
    correlationMatrix,
    returnRates: args.centreRates,
  });
  return centredStats(mix, scale!);
}
