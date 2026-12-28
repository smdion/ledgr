/** A working year's contributions sized, before anything is credited. */
import type { resolveAccumulationConfig } from "../override-resolution";
import { yearContributionTarget, partYearBasis } from "./contribution-target";
import { routeYearSlots, yearContributionLimits } from "./contribution-slots";
import {
  asConfigured,
  heldThisPart,
  type LimitGrowth,
  partOverLimit,
  specsSizeSaving,
} from "../contribution-projection";
import { overflowByParent, scaleRetirementPart } from "../overflow-by-parent";
import { yearIraDeduction } from "../spec-caps";
import { untaxedOver, untaxedShares } from "../spec-routing";
import { overflowAfterTax } from "./over-limit-tax";
import { yearContributionTotals } from "./contribution-credits";
import { roundToCents, sumBy } from "../../../utils/math";
import { fundGapYearSaving } from "./gap-year-saving";
import { withStoredAmounts } from "../maximize-rows";
import { MAX_BROKERAGE_RAMP_YEARS } from "../../../constants";
import { gapYearNeed, type GapYearNeed } from "../gap-year-need";
import { rmdIncomeByOwner } from "./decumulation-income";
import { growYearTaxTables } from "./year-tax-tables";
import {
  fullYearSkipped,
  wagesBeforePlan,
  workingYearWages,
} from "./working-year-wages";
import { wagesByPersonOf } from "./salary-by-person";
import type { ContributionState } from "@/lib/pure/contributions/contribution-state";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/**
 * Year 0's basis, the target and employer match, the IRS limits, the routed
 * slots and their totals, with the Portfolio saving the pay left after
 * spending funds (fundGapYearSaving). Reads the balances not at all.
 */
export function sizeYearContributions(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  terms: {
    yearIndex: number;
    config: ReturnType<typeof resolveAccumulationConfig>;
    lgf: LimitGrowth;
  },
) {
  const { yearIndex } = terms;
  const {
    year,
    age,
    effectiveSalary: projectedSalary,
    effectiveSalaryByPerson: projectedSalaryByPerson,
  } = setup;
  const { input, hasPerPersonSalary, TAX_ADVANTAGED } = ctx;
  const currentSalary = setup.jobsPay.total;
  // This year's specs: someone not at work this year has theirs zeroed.
  const specs = setup.yearSpecs ?? state.contributionSpecs;
  const route = (s: typeof specs) =>
    routeYearContributions(ctx, state, setup, { ...terms, specs: s });
  const first = route(specs);
  // None of these changes as the year's saving is re-sized.
  const owed = rmdIncomeByOwner(ctx, state, year);
  const before = wagesBeforePlan(ctx, setup);
  // The tables are grown only when the need or its draw reads them: a Simulation runs this year in
  // every trial.
  let grown: ReturnType<typeof growYearTaxTables> | undefined;
  const tables = () => (grown ??= growYearTaxTables(ctx, state, year, age));
  // The year's need, from the sized year's pay and contributions before any is credited. The last
  // sizing's is kept: the year ends on it.
  let last: { sized: typeof first; ramp: number; is: GapYearNeed } | undefined;
  const needOf = (sized: typeof first, ramp: number) => {
    if (last?.sized === sized && last.ramp === ramp) return last.is;
    const { slots, proRate } = sized;
    const is = gapYearNeed(ctx, {
      year,
      age,
      fraction: proRate,
      payByPerson: hasPerPersonSalary
        ? projectedSalaryByPerson
        : new Map([[input.salaryPersonId, projectedSalary]]),
      budget: state.projectedExpenses * proRate,
      spendingSource: setup.source.spendingSource,
      employeeContributions:
        roundToCents(sumBy(slots, (s) => s.employeeContrib)) + ramp,
      yearWages: workingYearWages(ctx, setup, sized, before),
      saving: fullYearSkipped(sized),
      tables,
      balances: state.balances,
      owed,
    });
    last = { sized, ramp, is };
    return is;
  };
  const firstRamp = yearRampAmount(
    yearIndex,
    input.brokerageContributionRamp,
    first.contribution,
  );
  const funded = fundGapYearSaving(
    specs,
    firstRamp,
    first,
    route,
    (sized, ramp) => needOf(sized, ramp).need,
  );
  const contributionSpecs = funded.specs;
  const rampAmount = funded.ramp;
  const {
    useRealContributions,
    proRate,
    lateYearCut,
    skippedShare,
    iraDeductionOn,
    targetContribution,
    contribution,
    slots,
    routeWarnings,
    specOverflow,
    rateCeilingScale,
    cappedAmounts,
    specCuts,
  } = funded.sized;
  if (funded.skipped > 0)
    routeWarnings.push({
      kind: "portfolio-saving-skipped",
      year,
      amount: funded.skipped,
    });

  const {
    totalEmployee,
    totalEmployer,
    totalRoth,
    totalTraditional,
    overflow,
    totalTaxAdvSpace,
  } = yearContributionTotals(
    slots,
    useRealContributions,
    specOverflow,
    state,
    projectedSalary,
    currentSalary,
    TAX_ADVANTAGED,
    year,
    age,
  );

  const gapNeed = needOf(funded.sized, rampAmount);
  routeWarnings.push(...gapNeed.warnings);

  return {
    useRealContributions: Boolean(useRealContributions),
    proRate,
    lateYearCut,
    skippedShare,
    iraDeductionOn,
    targetContribution,
    contribution,
    slots,
    routeWarnings,
    rateCeilingScale,
    totalEmployee,
    totalEmployer,
    totalRoth,
    totalTraditional,
    overflow,
    totalTaxAdvSpace,
    rampAmount,
    gapNeed,
    contributionSpecs,
    cappedAmounts,
    specCuts,
    matchBySpec: funded.sized.matchBySpec,
    /** Year 0's wages before the plan (`wagesBeforePlan`); 0 after year 0. */
    wagesBefore: before,
  };
}

/** A part year's basis, the target and match, the IRS limits and the routed slots, for `specs`:
 *  a working year's, or a split retirement year's work months (`workShare`, UD-02). */
export function routeYearContributions(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  terms: {
    yearIndex: number;
    config: ReturnType<typeof resolveAccumulationConfig>;
    lgf: LimitGrowth;
    specs: ProjectionLoopState["contributionSpecs"];
  },
) {
  const { yearIndex, config, lgf } = terms;
  // Someone away, saving stopped, or Portfolio saving cut to what the pay has left.
  const hasOwnSpecs = terms.specs !== state.contributionSpecs;
  // Year 0 keeps a maximize row's stored amount: it holds this year's room.
  const contributionSpecs =
    yearIndex === 0 && terms.specs
      ? withStoredAmounts(terms.specs)
      : terms.specs;
  const {
    year,
    effectiveSalary: projectedSalary,
    effectiveSalaryByPerson: projectedSalaryByPerson,
  } = setup;
  const { input, firstYearFraction } = ctx;
  const currentSalary = setup.jobsPay.total;
  const { activeBaseYearContributions, activeBaseYearEmployerMatch } = state;

  const basis = partYearBasis(
    yearIndex,
    setup,
    activeBaseYearContributions,
    activeBaseYearEmployerMatch,
    firstYearFraction,
    contributionSpecs,
    hasOwnSpecs,
  );
  const { useRealContributions, proRate } = basis;
  const target = yearContributionTarget(ctx, state, setup, basis, {
    config,
    lgf,
    contributionSpecs,
    hasOwnSpecs,
  });
  const { targetContribution, yearEmployerMatch, personPay, contribution } =
    target;
  const sizedBySpecs = specsSizeSaving(state.contributionSpecs);
  const { capped, yearLimits, capRun } = yearContributionLimits(
    contributionSpecs,
    year,
    input,
    lgf,
    projectedSalary,
    currentSalary,
    personPay,
    yearEmployerMatch,
    wagesByPersonOf(ctx, projectedSalary, projectedSalaryByPerson) ?? null,
    useRealContributions,
    activeBaseYearContributions,
    target.employerWeight,
    sizedBySpecs,
  );
  const cappedAmounts = capped?.capped.map((c) => c.cappedAnnual) ?? [];
  const { lateYearCut, specCuts } = basis.inYearMoney(capped?.capped ?? []);
  // Year 0 from the paycheck sizes each spec on its own capped and configured money.
  const specs = contributionSpecs ?? [];
  const held = specs.map((s, i) =>
    heldThisPart(
      useRealContributions ? s.baseAnnual : cappedAmounts[i]!,
      proRate,
      specCuts[i]!,
    ),
  );
  const overLimit = partOverLimit(
    specs,
    { year, proRate },
    specs.map((s, i) =>
      useRealContributions
        ? asConfigured(s).baseAnnual
        : capped!.capped[i]!.annual,
    ),
    held,
  );
  const { slots, routeWarnings, rateCeilingScale, ...routed } = routeYearSlots(
    useRealContributions,
    activeBaseYearContributions,
    yearEmployerMatch,
    proRate,
    lateYearCut,
    yearLimits,
    config,
    contributionSpecs,
    sizedBySpecs ? capped : null,
    contribution,
    projectedSalary,
    targetContribution,
    overLimit,
  );
  const fullYear = specs.map((s, i) =>
    useRealContributions ? s.baseAnnual : cappedAmounts[i]!,
  );
  const skippedShare = untaxedShares(specs, fullYear);
  // The tax year's IRA money: a split retirement year's stops at the last work month (its months
  // before the plan count, as its wages' do), and the rate ceiling cuts every row alike.
  const { workShare, planShare } = setup;
  const paidShare = workShare > 0 ? 1 - planShare + workShare : 1;
  const iraDeductionOn = yearIraDeduction(
    specs,
    fullYear.map((money) => money * paidShare * (rateCeilingScale ?? 1)),
    capRun.year,
  );
  // The rate ceiling scaled Retirement's overflow, so its untaxed part too.
  const limitUntaxed = untaxedOver(specs, overLimit);
  const untaxed = scaleRetirementPart(
    overflowByParent((p) => limitUntaxed[p] + routed.capUntaxed[p]),
    rateCeilingScale ?? 1,
  );
  const specOverflow = overflowAfterTax(
    ctx,
    state,
    setup,
    { slots, proRate, lateYearCut, skippedShare, iraDeductionOn },
    routed.specOverflow,
    untaxed,
  );

  return {
    useRealContributions,
    proRate,
    lateYearCut,
    skippedShare,
    iraDeductionOn,
    targetContribution,
    contribution,
    slots,
    routeWarnings,
    specOverflow,
    rateCeilingScale,
    /** Each spec's full-year money as its IRS caps keep it, in spec order. */
    cappedAmounts,
    /** Each spec's part-year cut, in spec order (0 in a whole year). */
    specCuts,
    /** What the part holds of each spec's capped money, in spec order, and the year's cap run. */
    capsHeld: { held, capRun },
    /** Each spec's employer match for the year, in spec order. */
    matchBySpec: target.matchBySpec,
  };
}

/** The brokerage contribution ramp: $X more each year from year 1, none in a stopped year. */
function yearRampAmount(
  yearIndex: number,
  brokerageContributionRamp: ProjectionContext["input"]["brokerageContributionRamp"],
  contribution: ContributionState,
) {
  const rampYear = Math.min(yearIndex, MAX_BROKERAGE_RAMP_YEARS);
  return brokerageContributionRamp != null &&
    brokerageContributionRamp > 0 &&
    yearIndex > 0 &&
    contribution.kind !== "stopped"
    ? roundToCents(brokerageContributionRamp * rampYear)
    : 0;
}
