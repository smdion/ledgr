/**
 * Social Security claiming-age calculator: a person's own benefit, a spouse's with the top-up, and
 * a claiming-age sweep calling `calculateProjection()` as a black box. The law's ages and shares
 * are in `lib/config/social-security.ts`.
 */
import { assessPlan } from "./plan-outcome";
import { calculateProjection } from "../engine";
import type { ProjectionInput } from "../engine/types";
import {
  fraBirthYear,
  getClaimingAdjustmentMultiplier,
  getFullRetirementAge,
  getSpousalAdjustmentMultiplier,
  SPOUSAL_BENEFIT_BASE_RATE,
  SS_EARLIEST_CLAIMING_AGE_MONTHS,
  SS_LATEST_CLAIMING_AGE_MONTHS,
} from "../../config/social-security";

/**
 * A worker's own benefit for claiming at `claimingAgeMonths` instead of FRA. `pia` is the benefit
 * at FRA; the result is for the same period, a year in the engine, a month as SSA quotes it.
 */
export function computeAdjustedBenefit(
  pia: number,
  cohortYear: number,
  claimingAgeMonths: number,
): number {
  const fra = getFullRetirementAge(cohortYear);
  return pia * getClaimingAdjustmentMultiplier(fra, claimingAgeMonths);
}

/**
 * The claiming spouse's annual benefit: own (adjusted at the claim age) plus any spousal top-up
 * (reduced at `excessStartAgeMonths`, on the CLAIMING spouse's FRA; POMS RS 00202.001).
 * `spouseOwnPia` is 0 for a spouse with no record of their own.
 */
export function computeSpousalBenefit(
  spouseOwnPia: number,
  workerPia: number,
  spouseCohortYear: number,
  spouseClaimingAgeMonths: number,
  excessStartAgeMonths = spouseClaimingAgeMonths,
): number {
  const own = computeAdjustedBenefit(
    spouseOwnPia,
    spouseCohortYear,
    spouseClaimingAgeMonths,
  );
  // Less the own benefit as payable with delayed credits, never below the PIA: an early
  // claim's reduction stays out of it (402(k)(3)(A); 20 CFR 404.407(a)).
  const excess = Math.max(
    0,
    SPOUSAL_BENEFIT_BASE_RATE * workerPia - Math.max(spouseOwnPia, own),
  );
  return (
    own +
    excess *
      getSpousalAdjustmentMultiplier(
        getFullRetirementAge(spouseCohortYear),
        excessStartAgeMonths,
      )
  );
}

type ClaimingAgeSweepCandidate = {
  /** Candidate claiming age, in whole years. */
  claimingAge: number;
  /** This person's adjusted annual benefit at this claiming age. */
  adjustedAnnualBenefit: number;
  /** Total net worth (all tax buckets) at end of plan for this candidate. */
  finalNetWorth: number;
  /** The plan fails for this candidate (assessPlan): a hard exclusion, never ranked in on
   *  `finalNetWorth`. */
  fails: boolean;
};

type ClaimingAgeSweepResult = {
  /** `pickClaimingAge`'s: the earliest age within $1 of the best final net
   *  worth. `null` when every candidate fails (nothing safe to recommend). */
  recommendedAge: number | null;
  /** Sorted by rank (`compareCandidates`), not claiming age; an age-ordered table must sort by
   *  `claimingAge` itself. */
  candidates: ClaimingAgeSweepCandidate[];
};

type ClaimingAgeSweepOptions = {
  /** Base projection input, read only by the default candidate builder. */
  input: ProjectionInput;
  /** Whose claiming age to sweep, for the default builder and the displayed
   *  `adjustedAnnualBenefit`. */
  personId: number;
  /** This person's PIA (annual benefit at FRA). */
  pia: number;
  /** Stored `YYYY-MM-DD`; the FRA table reads `fraBirthYear(dateOfBirth)`. */
  dateOfBirth: string;
  /** Claiming ages to test, in whole years. Defaults to every age 62-70. */
  ages?: number[];
  /** Builds each candidate's input from a claiming age. Required for a multi-person household
   *  (the default builder would freeze a spouse's top-up); the router supplies it from the
   *  household's full `perPersonSettings`. */
  buildCandidateInput?: (
    claimingAge: number,
    adjustedAnnualBenefit: number,
  ) => ProjectionInput;
};

function defaultCandidateAges(): number[] {
  const ages: number[] = [];
  for (
    let months = SS_EARLIEST_CLAIMING_AGE_MONTHS;
    months <= SS_LATEST_CLAIMING_AGE_MONTHS;
    months += 12
  ) {
    ages.push(months / 12);
  }
  return ages;
}

/**
 * Default candidate builder, correct only for a single-person household (no
 * `socialSecurityEntries`); throws for a multi-person one rather than freeze a spouse's entry.
 */
function buildDefaultCandidateInput(
  input: ProjectionInput,
  claimingAge: number,
  adjustedAnnualBenefit: number,
): ProjectionInput {
  if (input.socialSecurityEntries) {
    throw new Error(
      "sweepClaimingAges: a multi-person household (socialSecurityEntries present) requires an explicit buildCandidateInput — the default builder only patches one entry and would leave a spouse's spousal top-up frozen.",
    );
  }
  // Single person: the scalar path, as build-engine-payload.ts does.
  return {
    ...input,
    socialSecurityAnnual: adjustedAnnualBenefit,
    ssStartAge: claimingAge,
  };
}

function finalNetWorth(result: ReturnType<typeof calculateProjection>): number {
  const finalYear = result.projectionByYear[result.projectionByYear.length - 1];
  const balances = finalYear?.balanceByTaxType;
  if (!balances) return 0;
  return balances.preTax + balances.taxFree + balances.hsa + balances.afterTax;
}

/**
 * Rank: `fails` first (a hard exclusion), then `finalNetWorth` descending (benefit-maximizing,
 * the reverse of the bracket optimizer's cost sort).
 */
function compareCandidates(
  a: ClaimingAgeSweepCandidate,
  b: ClaimingAgeSweepCandidate,
): number {
  if (a.fails !== b.fails) return a.fails ? 1 : -1;
  return b.finalNetWorth - a.finalNetWorth;
}

/** Final net worth within this many dollars of the best counts as a tie. */
const CLAIMING_TIE_DOLLARS = 1;

/** The recommended claiming age: among the candidates whose plan holds, the
 *  earliest age whose final net worth is within $1 of the best. `null` when
 *  every candidate fails or none has a finite final net worth. */
export function pickClaimingAge(
  candidates: readonly ClaimingAgeSweepCandidate[],
): number | null {
  const holding = candidates.filter(
    (c) => !c.fails && Number.isFinite(c.finalNetWorth),
  );
  if (holding.length === 0) return null;
  const best = Math.max(...holding.map((c) => c.finalNetWorth));
  return Math.min(
    ...holding
      .filter((c) => c.finalNetWorth >= best - CLAIMING_TIE_DOLLARS)
      .map((c) => c.claimingAge),
  );
}

/**
 * Sweeps one person's claiming age over 62-70 (or a given subset) by end-of-plan household net
 * worth, recommending by `pickClaimingAge`. One `calculateProjection` per age.
 */
export function sweepClaimingAges(
  options: ClaimingAgeSweepOptions,
): ClaimingAgeSweepResult {
  const { input, pia } = options;
  const birthCohort = fraBirthYear(options.dateOfBirth);
  const ages = options.ages ?? defaultCandidateAges();
  const buildInput =
    options.buildCandidateInput ??
    ((claimingAge: number, adjustedAnnualBenefit: number) =>
      buildDefaultCandidateInput(input, claimingAge, adjustedAnnualBenefit));

  const candidates = ages
    .map((claimingAge) => {
      const adjustedAnnualBenefit = computeAdjustedBenefit(
        pia,
        birthCohort,
        claimingAge * 12,
      );
      const candidateInput = buildInput(claimingAge, adjustedAnnualBenefit);
      const result = calculateProjection(candidateInput);
      return {
        claimingAge,
        adjustedAnnualBenefit,
        finalNetWorth: finalNetWorth(result),
        fails: !assessPlan(result).succeeded,
      };
    })
    .sort(compareCandidates);

  return { recommendedAge: pickClaimingAge(candidates), candidates };
}
