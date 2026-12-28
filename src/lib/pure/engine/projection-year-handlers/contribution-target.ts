import {
  type AccountCategory,
  buildCategoryRecord,
  getAllCategories,
} from "../../../config/account-types";
import { roundToCents, safeDivide, sumBy } from "../../../utils/math";
import type { ContributionSpec } from "../types/contribution-spec";
import { pauseStopsMatch, specMatchOf } from "./spec-match";
import {
  basisCuts,
  contributionPart,
  configuredMoney,
  partYearMatchShares,
  specsSizeSaving,
  type LimitGrowth,
} from "../contribution-projection";
import type { resolveAccumulationConfig } from "../override-resolution";
import { contributionStateForYear } from "@/lib/pure/contributions/contribution-state";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** A part year's basis (year 0; a split year): paycheck amounts or specs, share, late-year cut. */
export function partYearBasis(
  yearIndex: number,
  setup: PreYearSetup,
  activeBaseYearContributions: ProjectionLoopState["activeBaseYearContributions"],
  activeBaseYearEmployerMatch: ProjectionLoopState["activeBaseYearEmployerMatch"],
  firstYearFraction: number,
  contributionSpecs: ProjectionLoopState["contributionSpecs"],
  /** The year's specs aren't the plan's: someone away, or some saving cut. */
  hasOwnSpecs: boolean,
) {
  // Year 0 reads the paycheck's per-account amounts (salary × rate can make false overflow),
  // unless the year has specs of its own: only they know what isn't saved. A job that starts or
  // ends: its cut below.
  const useRealContributions =
    yearIndex === 0 &&
    !hasOwnSpecs &&
    activeBaseYearContributions &&
    activeBaseYearEmployerMatch;

  // Pro-rated by the part year (contributionPart); each spec's cut, summed per category, comes off.
  const share = contributionPart(yearIndex, setup, firstYearFraction);
  const cuts = basisCuts(contributionSpecs ?? [], yearIndex, share);
  return { useRealContributions, proRate: share.proRate, ...cuts };
}

/** The year's contribution target and employer match, before IRS caps. */
export function yearContributionTarget(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  basis: ReturnType<typeof partYearBasis>,
  terms: {
    config: ReturnType<typeof resolveAccumulationConfig>;
    lgf: LimitGrowth;
    contributionSpecs: ProjectionLoopState["contributionSpecs"];
    hasOwnSpecs: boolean;
  },
) {
  const { useRealContributions, proRate, totalLateYearCut } = basis;
  const { config, lgf, contributionSpecs } = terms;
  const { hasPerPersonSalary } = ctx;
  const { effectiveSalary: projectedSalary, jobsPay } = setup;
  const projectedSalaryByPerson = setup.effectiveSalaryByPerson;
  const activeBaseYearContributions = state.activeBaseYearContributions;
  const activeBaseYearEmployerMatch = state.activeBaseYearEmployerMatch;
  const activeEmployerMatchRateByCategory =
    state.activeEmployerMatchRateByCategory;
  const amounts = {
    projectedSalary,
    salaryBase: jobsPay.total,
    limitGrowthFactor: lgf,
    personPay: hasPerPersonSalary
      ? { projected: projectedSalaryByPerson, base: jobsPay.byPerson }
      : undefined,
  };
  let targetContribution: number;
  if (useRealContributions) {
    targetContribution = roundToCents(
      Object.values(activeBaseYearContributions!).reduce((s, v) => s + v, 0) *
        proRate -
        totalLateYearCut,
    );
  } else if (contributionSpecs && specsSizeSaving(state.contributionSpecs)) {
    // Each row's yearly money as configured, before the IRS caps (capSpecs reads the same).
    targetContribution = roundToCents(
      sumBy(configuredMoney(contributionSpecs, amounts), (m) => m) * proRate,
    );
  } else {
    targetContribution = roundToCents(
      projectedSalary * Math.max(0, config.contributionRate) * proRate,
    );
  }

  // Employer match (grows with salary in future years; pro-rated for year 0)
  const specs = contributionSpecs ?? [];
  const match = partYearMatchShares(specs, proRate, setup.year);
  const matchBase = (category: AccountCategory) =>
    useRealContributions
      ? (activeBaseYearEmployerMatch![category] ?? 0)
      : projectedSalary *
        Math.max(0, activeEmployerMatchRateByCategory[category] ?? 0);
  const yearEmployerMatch: Record<AccountCategory, number> = Object.fromEntries(
    getAllCategories().map((cat) => [
      cat,
      roundToCents(matchBase(cat) * match.factor(cat)),
    ]),
  ) as Record<AccountCategory, number>;
  const contribution = contributionStateForYear({
    actual: Boolean(useRealContributions),
    savingStopped: setup.savingStopped,
    rate: config.contributionRate,
    defaultRate: state.accumulationDefaults.contributionRate,
    salary: projectedSalary,
  });
  const paused = contribution.kind === "paused";
  // With pay per person, a category's match is the sum of its specs' own.
  const specMatch =
    !useRealContributions && hasPerPersonSalary && contributionSpecs
      ? specMatchOf(state, setup, { partYearShare: match.share, paused })
      : undefined;
  if (specMatch) {
    // A category with no spec holding its match keeps the household rate (specs saying nothing
    // about whose it is), unless someone's away, when the away specs are what's left of it.
    const owned = new Set(
      specs.filter((s) => (s.employerShare ?? 0) > 0).map((s) => s.category),
    );
    for (const cat of getAllCategories())
      if (owned.has(cat) || setup.yearSpecs) yearEmployerMatch[cat] = 0;
    for (const spec of specs)
      yearEmployerMatch[spec.category] += specMatch(spec);
    for (const cat of getAllCategories())
      yearEmployerMatch[cat] = roundToCents(yearEmployerMatch[cat]);
  }
  // Stopped: no contributions and no match, whichever path sized them.
  const stopped = contribution.kind === "stopped";
  if (stopped) {
    targetContribution = 0;
    for (const cat of getAllCategories()) yearEmployerMatch[cat] = 0;
  }
  // Each spec's own match, which its account is credited: its own pay's, or its weight in the
  // category's match as it stands before a pause takes the paused specs' money out.
  const matchBySpec = specs.map((spec) => {
    if (stopped) return 0;
    if (specMatch) return specMatch(spec);
    const weight = match.weight(spec);
    if (!weight || (paused && pauseStopsMatch(spec))) return 0;
    return yearEmployerMatch[spec.category] * weight;
  });
  // Paused: no match that depends on contributing; flat employer money stays (specMatch does this itself).
  if (paused && !(specMatch && specs.length > 0)) {
    if (!contributionSpecs?.length) {
      for (const cat of getAllCategories()) yearEmployerMatch[cat] = 0;
    } else {
      const kept = buildCategoryRecord(() => 1);
      for (const spec of contributionSpecs)
        if (pauseStopsMatch(spec))
          kept[spec.category] -= spec.employerShare ?? 0;
      for (const cat of getAllCategories().filter((c) => c in kept))
        yearEmployerMatch[cat] = roundToCents(
          yearEmployerMatch[cat] * Math.max(0, kept[cat]),
        );
    }
  }
  const { personPay } = amounts;
  const sized = { targetContribution, yearEmployerMatch, personPay };
  // A year with specs of its own (someone away, or Portfolio saving cut) pays only some of a
  // category's match: each spec's weight in it comes from the year's own dollars.
  const ownMatch = terms.hasOwnSpecs ? specMatch : undefined;
  return {
    ...sized,
    contribution,
    matchBySpec,
    employerWeight: ownMatch
      ? (spec: ContributionSpec) =>
          safeDivide(ownMatch(spec), yearEmployerMatch[spec.category], 0)
      : match.weight,
  };
}
