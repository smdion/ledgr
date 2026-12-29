/**
 * The middle 90% of one year's return the Simulation expects at an age, from its own draws, so a
 * real year can be read against the plan. Seeded: the same plan always gives the same range.
 */
import {
  buildCorrelationMatrix,
  choleskyDecomposition,
  createPRNG,
  sampleBlendedReturn,
  type GlidePathEntry,
} from "./random";
import { centredReturn, centredReturnScales } from "./return-centre";
import { clampInflationRate } from "./inflation-rate";
import { returnRateAtAge, returnRatesByAge } from "./return-rate-breakpoints";
import type { SimulationNotConfigured } from "./not-configured";
import { COMPARISON_SEED } from "../../constants";

/** Enough that the range's edges settle to a tenth of a point. */
const DRAWS = 5_000;
const LOW_SHARE = 0.05;
const HIGH_SHARE = 0.95;

export type YearReturnRange = { age: number; low: number; high: number };

/** Why no range is given: the Simulation can't run, no primary person sets the age, or no plan
 *  sets the inflation rate. */
export type YearReturnRangesMissing =
  SimulationNotConfigured | "no_primary_person" | "no_plan";

export function yearReturnRanges(args: {
  ages: readonly number[];
  assetClasses: Parameters<typeof sampleBlendedReturn>[1];
  correlations: Parameters<typeof buildCorrelationMatrix>[1];
  glidePath: GlidePathEntry[];
  clampMin: number;
  clampMax: number;
  /** The pick's own line of yearly rates: given, each year's draws are centred on it, and an age
   *  before its first one gets no range. */
  returnRates?: readonly { label: string; rate: number }[];
  /** The plan's own inflation rate, added to each draw above inflation. */
  inflationRate: number;
}): YearReturnRange[] {
  const { assetClasses, correlations, glidePath, clampMin, clampMax } = args;
  if (assetClasses.length === 0 || glidePath.length === 0) return [];
  const correlationMatrix = buildCorrelationMatrix(assetClasses, correlations);
  const choleskyL = choleskyDecomposition(correlationMatrix);
  const inflation = clampInflationRate(args.inflationRate);
  const line = args.returnRates && returnRatesByAge(args.returnRates);
  const ages = line
    ? args.ages.filter((age) => returnRateAtAge(line, age) !== null)
    : args.ages;
  const scales = args.returnRates
    ? centredReturnScales({
        ages,
        assetClasses,
        correlationMatrix,
        glidePath,
        returnRates: args.returnRates,
        inflationRate: inflation,
      })
    : undefined;
  return ages.map((age, index) => {
    const rng = createPRNG(COMPARISON_SEED + age);
    const draws = Array.from({ length: DRAWS }, () =>
      Math.min(
        clampMax,
        Math.max(
          clampMin,
          centredReturn(
            sampleBlendedReturn(rng, assetClasses, choleskyL, glidePath, age),
            scales?.[index] ?? 1,
            inflation,
          ),
        ),
      ),
    ).sort((a, b) => a - b);
    return {
      age,
      low: draws[Math.floor(DRAWS * LOW_SHARE)]!,
      high: draws[Math.floor(DRAWS * HIGH_SHARE)]!,
    };
  });
}
