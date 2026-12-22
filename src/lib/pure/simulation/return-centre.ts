/**
 * A year's return as the Simulation runs it. The classes' draws are above inflation; the year's
 * inflation goes on top. Centred on a line of yearly rates, the gross return is also scaled by
 * k = (1 + the line's rate) / ((1 + the mix's median rate) (1 + the plan's inflation)).
 */
import { planEndAge } from "@/lib/pure/household/household-timeline";
import type { MonteCarloInput, TrialSetup } from "./monte-carlo.types";
import { clampInflationRate, withInflation } from "./inflation-rate";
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
  /** The plan's own inflation rate: the table's rates include it. */
  inflationRate: number;
}): number[] {
  const table = returnRatesByAge(args.returnRates);
  const inflation = clampInflationRate(args.inflationRate);
  return args.ages.map((age) => {
    const rate = returnRateAtAge(table, age);
    if (rate === null || !Number.isFinite(rate)) return 1;
    const mixRate = portfolioMedianRate(
      args.assetClasses,
      args.correlationMatrix,
      interpolateAllocations(args.glidePath, age),
    );
    return Math.max(0, (1 + rate) / (1 + withInflation(mixRate, inflation)));
  });
}

/** A year's blended mean and deviation with the year's inflation and the scale:
 *  k(1 + E)(1 + i) - 1 and k(1 + i)·V. */
export function centredStats(
  stats: { expectedReturn: number; volatility: number },
  scale: number,
  inflation: number,
): { expectedReturn: number; volatility: number } {
  const factor = scale * (1 + inflation);
  return {
    expectedReturn: factor * (1 + stats.expectedReturn) - 1,
    volatility: factor * stats.volatility,
  };
}

/** A year's blended return with the year's inflation and the scale (a scale of exactly 1 and no
 *  inflation change nothing). */
export function centredReturn(
  annualReturn: number,
  scale: number,
  inflation: number,
): number {
  return scale === 1 && inflation === 0
    ? annualReturn
    : scale * (1 + annualReturn) * (1 + inflation) - 1;
}

/** The run's scales by year index from the plan's first age, or undefined when not centred. */
export function planReturnScales(
  input: MonteCarloInput,
  correlationMatrix: number[][],
): number[] | undefined {
  const { engineInput, centreRates } = input;
  if (!centreRates) return undefined;
  const startAge = engineInput.currentAge;
  return centredReturnScales({
    ages: Array.from(
      { length: planEndAge(engineInput) - startAge + 1 },
      (_, yearIndex) => startAge + yearIndex,
    ),
    assetClasses: input.assetClasses,
    correlationMatrix,
    glidePath: input.glidePath,
    returnRates: centreRates,
    inflationRate: engineInput.inflationRate,
  });
}

/** A trial's draws above inflation, one a year from the plan's first age: correlated log-normal
 *  classes blended by the age's glide path. The trial adds its own inflation (trialYearReturns). */
export function trialYearDraws(
  rng: ReturnType<typeof createPRNG>,
  setup: TrialSetup,
  numYears: number,
): number[] {
  const startAge = setup.engineInput.currentAge;
  return Array.from({ length: numYears }, (_, yearIndex) =>
    sampleBlendedReturn(
      rng,
      setup.assetClasses,
      setup.choleskyL,
      setup.glidePath,
      startAge + yearIndex,
    ),
  );
}

/** Each year's return as the trial runs it: the draw with `inflationAt` the year (the rate of
 *  the prices at its close), scaled when centred, then clamped (extreme returns are cut). */
export function trialYearReturns(
  setup: TrialSetup,
  draws: readonly number[],
  inflationAt: (yearIndex: number) => number,
): { label: string; rate: number }[] {
  const startAge = setup.engineInput.currentAge;
  return draws.map((draw, yearIndex) => {
    const scale = setup.returnScales?.[yearIndex] ?? 1;
    const rate = centredReturn(draw, scale, inflationAt(yearIndex));
    return {
      label: `Age ${startAge + yearIndex}`,
      rate: Math.min(Math.max(rate, setup.clampMin), setup.clampMax),
    };
  });
}

/** A year's blended mean and deviation as the trial draws them, at the plan's own inflation
 *  (centred when it is). */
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
  const scale = setup.returnScales?.[yearIndex] ?? 1;
  const inflation = clampInflationRate(setup.engineInput.inflationRate);
  return stats && centredStats(stats, scale, inflation);
}
