/**
 * Centring the Simulation on the household's return table: each year's blended gross return is
 * scaled by k = (1 + table rate) / (1 + the mix's median compounding rate), so a typical run
 * compounds at the table's rate. Log-volatility and correlations are unchanged.
 */
import { planEndAge } from "@/lib/pure/household/household-timeline";
import type { MonteCarloInput, TrialSetup } from "./monte-carlo.types";
import {
  blendedReturnStats,
  interpolateAllocations,
  portfolioMedianRate,
  sampleBlendedReturn,
  type createPRNG,
  type GlidePathEntry,
  type WeightedAssetClass,
} from "./random";
import { returnRateAtAge, returnRatesByAge } from "./return-rate-breakpoints";

/**
 * The scale for each of `ages`. The table's last rate holds past its end; a rate of -100% or
 * below holds k at 0 (the year lands on the clamp). Below the first rate k = 1: the routers
 * refuse that case first (`no_return_rate`).
 */
export function centredReturnScales(args: {
  ages: readonly number[];
  assetClasses: readonly WeightedAssetClass[];
  correlationMatrix: number[][];
  glidePath: GlidePathEntry[];
  returnRates: readonly { label: string; rate: number }[];
}): number[] {
  const table = returnRatesByAge(args.returnRates);
  return args.ages.map((age) => {
    const rate = returnRateAtAge(table, age);
    if (rate === null || !Number.isFinite(rate)) return 1;
    const mixRate = portfolioMedianRate(
      args.assetClasses,
      args.correlationMatrix,
      interpolateAllocations(args.glidePath, age),
    );
    return Math.max(0, (1 + rate) / (1 + mixRate));
  });
}

/** A year's blended mean and deviation after the scale: k(1 + E) - 1 and k·V. */
export function centredStats(
  stats: { expectedReturn: number; volatility: number },
  scale: number,
): { expectedReturn: number; volatility: number } {
  return {
    expectedReturn: scale * (1 + stats.expectedReturn) - 1,
    volatility: scale * stats.volatility,
  };
}

/** A year's blended return after the scale (a scale of exactly 1 changes nothing). */
export function centredReturn(annualReturn: number, scale: number): number {
  return scale === 1 ? annualReturn : scale * (1 + annualReturn) - 1;
}

/** The run's scales by year index from the plan's first age, or undefined when not centred. */
export function planReturnScales(
  input: MonteCarloInput,
  correlationMatrix: number[][],
): number[] | undefined {
  if (!input.centreOnReturnRates) return undefined;
  const { engineInput } = input;
  const startAge = engineInput.currentAge;
  return centredReturnScales({
    ages: Array.from(
      { length: planEndAge(engineInput) - startAge + 1 },
      (_, yearIndex) => startAge + yearIndex,
    ),
    assetClasses: input.assetClasses,
    correlationMatrix,
    glidePath: input.glidePath,
    returnRates: engineInput.returnRates,
  });
}

/** One year's draw as a trial takes it: correlated log-normal classes blended by the age's
 *  glide path, scaled when centred, then clamped (extreme returns are cut). */
export function trialYearReturn(
  rng: ReturnType<typeof createPRNG>,
  setup: TrialSetup,
  yearIndex: number,
  age: number,
): number {
  const draw = sampleBlendedReturn(
    rng,
    setup.assetClasses,
    setup.choleskyL,
    setup.glidePath,
    age,
  );
  const scale = setup.returnScales?.[yearIndex] ?? 1;
  return Math.min(
    Math.max(centredReturn(draw, scale), setup.clampMin),
    setup.clampMax,
  );
}

/** A year's blended mean and deviation as the trial draws them (centred when it is). */
export function trialYearStats(
  setup: TrialSetup,
  yearIndex: number,
  age: number,
): { expectedReturn: number; volatility: number } | null {
  const stats = blendedReturnStats(
    setup.assetClasses,
    setup.correlationMatrix,
    setup.glidePath,
    age,
  );
  const scale = setup.returnScales?.[yearIndex];
  return stats && scale !== undefined ? centredStats(stats, scale) : stats;
}
