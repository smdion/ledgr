/**
 * Searches the household's own marginal bracket rates for the `rothBracketTarget` leaving the most
 * after-tax value in today's dollars (`retirementValue`), while funding spending.
 * Calls `calculateProjection()` as a black box via `decumulationOverrides`; no engine changes.
 */
import { withControlledOverrides } from "@/lib/pure/contributions/controlled-overrides";
import { retirementValue, VALUE_TIE_TOLERANCE } from "./after-tax-value";
import {
  calculateProjection,
  conversionOff,
  resolveDecumulationConfig,
} from "../engine";
import type {
  ProjectionInput,
  DecumulationOverride,
  EngineDecumulationYear,
} from "../engine/types";

export type BracketOptimizerCandidate = {
  target: number;
  /** The ranking's value: spending in retirement plus the after-tax money left, in today's dollars. */
  afterTaxValue: number;
  /** Σ (`taxCost` + `rothConversionTaxCost` + `penaltyCost` + `irmaaCost`) over decumulation,
   *  in each year's own dollars: shown beside the value, never ranked on. */
  lifetimeTax: number;
  /** Traditional (pre-tax) balance left at end of plan for this candidate. */
  traditionalEnd: number;
  /** Ranking signal: floored `unmetNeed` summed over `unmetNeedMaterial` years. Never add
   *  `nonRetirementShortfall`: it is part of `unmetNeed`. */
  shortfallScore: number;
  /** `retirementDepletionAge !== null`: a hard exclusion regardless of value. Depletion
   *  only, not assessPlan: unmet spending is ranked by `shortfallScore`, so a household where
   *  every candidate falls short still gets a ranking. */
  depleted: boolean;
};

export type BracketOptimizerResult = {
  /** The target to switch to. `null` = the current setting already scores
   *  best among the candidates (or no candidate is feasible), i.e. there
   *  is nothing to recommend. */
  recommendedTarget: number | null;
  /** The household's current `rothBracketTarget`, echoed back so a caller
   *  doesn't need to re-derive it from `input` to compare against
   *  `recommendedTarget`. `null` when the plan has none configured. */
  currentTarget: number | null;
  candidates: BracketOptimizerCandidate[];
};

/**
 * Candidate rates: the marginal rates of every stored tax year the plan reads (the newest's
 * `taxBrackets` and each `earlierTaxYears` entry's), plus its current `rothBracketTarget`, so
 * staying put is scored too. De-duplicated, ascending.
 */
function candidateRates(input: ProjectionInput): number[] {
  const { taxBrackets, earlierTaxYears, rothBracketTarget } =
    input.decumulationDefaults.distributionTaxRates;
  const rates = new Set<number>();
  for (const brackets of [
    taxBrackets,
    ...(earlierTaxYears ?? []).map((y) => y.taxBrackets),
  ]) {
    for (const b of brackets ?? []) if (b.rate > 0) rates.add(b.rate);
  }
  if (rothBracketTarget != null) rates.add(rothBracketTarget);
  return Array.from(rates).sort((a, b) => a - b);
}

/** First year the plan is in decumulation — the input's own year, not a
 *  scan of `projectionByYear` (this runs BEFORE any projection exists). */
function firstDecumulationYear(input: ProjectionInput): number {
  return input.retirementYear;
}

/**
 * One candidate: a sticky `decumulationOverrides` entry from the first decumulation year, moving
 * `rothConversionTarget` and `rmdSmoothingMaxBracketTarget` with the bracket target when those
 * features are on, so each candidate is one the household could really adopt.
 */
function candidateOverride(
  input: ProjectionInput,
  target: number,
): DecumulationOverride {
  const { distributionTaxRates } = input.decumulationDefaults;
  return {
    year: firstDecumulationYear(input),
    rothBracketTarget: target,
    // A 0% target leaves the conversion rate unset: a rate of 0 is off, a 0% bracket converts.
    // A saved rate of 0 stays: the household's conversions are off, so its candidates are too.
    ...(distributionTaxRates.enableRothConversions &&
    target > 0 &&
    !conversionOff(distributionTaxRates.rothConversionTarget)
      ? { rothConversionTarget: target }
      : {}),
    ...(input.decumulationDefaults.rmdSmoothingEnabled
      ? { rmdSmoothingMaxBracketTarget: target }
      : {}),
  };
}

/** The plan as a candidate scores it. */
function buildCandidateInput(
  input: ProjectionInput,
  target: number,
): ProjectionInput {
  const override = candidateOverride(input, target);
  return {
    ...input,
    // The candidate's fields win over the saved rows' — a saved later-year
    // row must not quietly undo the target being scored.
    decumulationOverrides: withControlledOverrides(
      input.decumulationOverrides,
      [override, ...savedRateRows(input, override)],
    ),
  };
}

/** withControlledOverrides strips the saved rows' rates; savedRateRows puts back, at the
 *  candidate's first year and each later saved row's year, the rate the engine's resolver reads
 *  there: 0 stays off, any other rate becomes the candidate's. */
function savedRateRows(
  input: ProjectionInput,
  override: DecumulationOverride,
): DecumulationOverride[] {
  const rate = override.rothConversionTarget;
  if (rate === undefined) return [];
  const saved = [...input.decumulationOverrides].sort(
    (a, b) => a.year - b.year,
  );
  const years = [
    override.year,
    ...new Set(saved.map((o) => o.year).filter((y) => y > override.year)),
  ];
  const live = years.map((year) => ({
    year,
    off: conversionOff(
      resolveDecumulationConfig(year, input.decumulationDefaults, saved)
        .rothConversionTarget,
    ),
  }));
  if (!live.some((l) => l.off)) return [];
  return live.map((l) => ({
    year: l.year,
    rothConversionTarget: l.off ? 0 : rate,
  }));
}

/** The retirement years a saved row's conversion rate still sets once `target` is applied to the
 *  settings, as runs of years: `target` was scored without it. A saved 0 was scored as off. */
export function ownRateYears(
  input: ProjectionInput,
  target: number,
): { from: number; to: number }[] {
  if (candidateOverride(input, target).rothConversionTarget === undefined)
    return [];
  const saved = [...input.decumulationOverrides].sort(
    (a, b) => a.year - b.year,
  );
  const runs: { from: number; to: number }[] = [];
  for (
    let year = firstDecumulationYear(input);
    year <= input.projectionEndYear;
    year++
  ) {
    const rate = resolveDecumulationConfig(
      year,
      input.decumulationDefaults,
      saved,
    ).rothConversionTarget;
    if (rate === undefined || conversionOff(rate) || rate === target) continue;
    const last = runs.at(-1);
    if (last?.to === year - 1) last.to = year;
    else runs.push({ from: year, to: year });
  }
  return runs;
}

function decumulationYears(
  projectionByYear: (EngineDecumulationYear | { phase: string })[],
): EngineDecumulationYear[] {
  return projectionByYear.filter(
    (y): y is EngineDecumulationYear => y.phase === "decumulation",
  );
}

/** A candidate's score: its decumulation years' after-tax value, and the facts shown beside it. */
function scoreCandidate(
  target: number,
  result: ReturnType<typeof calculateProjection>,
  input: ProjectionInput,
): BracketOptimizerCandidate {
  const decumYears = decumulationYears(result.projectionByYear);
  const lifetimeTax = decumYears.reduce(
    (sum, y) =>
      sum +
      y.taxCost +
      y.rothConversionTaxCost +
      (y.penaltyCost ?? 0) +
      y.irmaaCost,
    0,
  );
  const finalYear = result.projectionByYear[result.projectionByYear.length - 1];
  const traditionalEnd = finalYear?.balanceByTaxType.preTax ?? 0;

  // Ranking signal: floored `unmetNeed` keyed off the canonical `unmetNeedMaterial` flag (see
  // BracketOptimizerCandidate.shortfallScore).
  const shortfallScore = decumYears.reduce(
    (sum, y) => sum + (y.unmetNeedMaterial ? (y.unmetNeed ?? 0) : 0),
    0,
  );

  return {
    target,
    afterTaxValue: retirementValue(decumYears, input),
    lifetimeTax,
    traditionalEnd,
    shortfallScore,
    depleted: result.retirementDepletionAge !== null,
  };
}

/** Shortfall gap (dollars) below which two candidates tie: the solver's
 *  rounding moves `shortfallScore` by a few dollars between targets, and a
 *  strict comparison would let that noise pick the recommendation. */
const SHORTFALL_TIE_TOLERANCE = 50;

/**
 * Rank: `depleted` first (a hard exclusion), then `shortfallScore` ascending, then `afterTaxValue`
 * descending; values within the tolerance rank the current target first, since moving gains nothing.
 * Shortfall ranks rather than filters, so a household with a small shortfall year still gets one.
 */
const compareCandidates =
  (currentTarget: number | null) =>
  (a: BracketOptimizerCandidate, b: BracketOptimizerCandidate): number => {
    if (a.depleted !== b.depleted) return a.depleted ? 1 : -1;
    if (Math.abs(a.shortfallScore - b.shortfallScore) > SHORTFALL_TIE_TOLERANCE)
      return a.shortfallScore - b.shortfallScore;
    if (Math.abs(a.afterTaxValue - b.afterTaxValue) > VALUE_TIE_TOLERANCE)
      return b.afterTaxValue - a.afterTaxValue;
    return (
      Number(b.target === currentTarget) - Number(a.target === currentTarget)
    );
  };

/**
 * Searches the household's own marginal bracket rates for the `rothBracketTarget` leaving the most
 * after-tax value while funding spending through end of plan.
 * One `calculateProjection` per candidate rate (typically 3-5).
 */
export function optimizeRothBracketTarget(
  input: ProjectionInput,
): BracketOptimizerResult {
  const currentTarget =
    input.decumulationDefaults.distributionTaxRates.rothBracketTarget ?? null;
  const rates = candidateRates(input);

  const candidates = rates
    .map((target) => {
      const candidateInput = buildCandidateInput(input, target);
      const result = calculateProjection(candidateInput);
      return scoreCandidate(target, result, input);
    })
    .sort(compareCandidates(currentTarget));

  const best = candidates[0];
  const recommendedTarget =
    best === undefined || best.depleted || best.target === currentTarget
      ? null
      : best.target;

  return { recommendedTarget, currentTarget, candidates };
}
