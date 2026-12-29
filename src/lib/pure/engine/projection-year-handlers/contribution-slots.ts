import type { AccumulationSlot } from "../types/routing";
import { roundToCents } from "../../../utils/math";
import {
  type AccountCategory,
  buildCategoryRecord,
  getAllCategories,
  isOverflowTarget,
  getRothFraction as configGetRothFraction,
} from "../../../config/account-types";
import type { resolveAccumulationConfig } from "../override-resolution";
import {
  routeWaterfall,
  routePercentage,
  remainingRoom,
} from "../contribution-routing";
import {
  routeFromSpecs,
  capSpecs,
  slotLimits,
  paycheckYearSpill,
  yearCapContext,
  type YearCapRun,
} from "../spec-routing";
import { noOverflow, scaleOverflow } from "../overflow-by-parent";
import { proRatedPortfolioParts } from "../slot-portfolio-part";
import { accountGroupLimits } from "@/lib/pure/contributions/contribution-caps";
import type { ContributionState } from "@/lib/pure/contributions/contribution-state";
import { applyRateCeiling } from "./rate-ceiling";
import type {
  yearContributionTarget,
  partYearBasis,
} from "./contribution-target";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** The specs capped per person, and the year's IRS limit per slot. */
export function yearContributionLimits(
  contributionSpecs: ProjectionLoopState["contributionSpecs"],
  year: number,
  input: Pick<ProjectionContext["input"], "irsLimitCaps" | "limitGrowthRate">,
  lgf: YearCapRun["amounts"]["limitGrowthFactor"],
  projectedSalary: number,
  currentSalary: number,
  personPay: ReturnType<typeof yearContributionTarget>["personPay"],
  yearEmployerMatch: Record<AccountCategory, number>,
  wagesByPerson: YearCapRun["year"]["wagesByPerson"],
  useRealContributions: ReturnType<
    typeof partYearBasis
  >["useRealContributions"],
  activeBaseYearContributions: ProjectionLoopState["activeBaseYearContributions"],
  employerWeight: ReturnType<typeof yearContributionTarget>["employerWeight"],
  sizedBySpecs: boolean,
) {
  // IRS limits: the year's own stored limits, grown at the limit growth rate;
  // the specs are capped per person (ages at Dec 31 of this year), and every
  // path sizes its slot limits from the household's group limits, once each.
  const { irsLimitCaps } = input;
  const hasSpecs = !!contributionSpecs && contributionSpecs.length > 0;
  const capRun: YearCapRun = {
    amounts: {
      projectedSalary,
      salaryBase: currentSalary,
      limitGrowthFactor: lgf,
      personPay,
    },
    year: {
      ctx: yearCapContext(input, year),
      people: irsLimitCaps.people,
      employerMatch: yearEmployerMatch,
      employerWeight,
      wagesByPerson,
    },
  };
  const capped = hasSpecs
    ? capSpecs(contributionSpecs!, capRun.amounts, capRun.year)
    : null;
  // A rate's saving is routed to any account type, so its limits are every account's.
  const groupLimits =
    capped && sizedBySpecs
      ? capped.groupLimits
      : accountGroupLimits(irsLimitCaps.accounts, {
          ...capRun.year.ctx,
          people: irsLimitCaps.people.map((p) => ({ ...p, wages: null })),
        });
  const cappedByCategory = buildCategoryRecord(() => 0);
  contributionSpecs?.forEach((spec, i) => {
    cappedByCategory[spec.category] += capped!.capped[i]!.cappedAnnual;
  });
  const yearLimits = slotLimits(
    groupLimits,
    useRealContributions ? activeBaseYearContributions! : cappedByCategory,
  );

  return { capped, yearLimits, capRun };
}

/** The year's contribution slots, routed by the path that sizes them. */
export function routeYearSlots(
  useRealContributions: ReturnType<
    typeof partYearBasis
  >["useRealContributions"],
  activeBaseYearContributions: ProjectionLoopState["activeBaseYearContributions"],
  yearEmployerMatch: Record<AccountCategory, number>,
  proRate: number,
  lateYearCut: Record<AccountCategory, number>,
  yearLimits: ReturnType<typeof slotLimits>,
  config: ReturnType<typeof resolveAccumulationConfig>,
  contributionSpecs: ProjectionLoopState["contributionSpecs"],
  capped: ReturnType<typeof yearContributionLimits>["capped"], // null: the rate sizes the saving (specsSizeSaving)
  contribution: ContributionState,
  projectedSalary: number,
  targetContribution: number,
  overLimit: readonly number[], // each spec's money over its limits in the part (partOverLimit)
) {
  let slots: AccumulationSlot[];
  let routeWarnings: ReturnType<typeof routeWaterfall>["warnings"];
  let specOverflow = noOverflow(); // per-account routing's overflow (IRS and account caps), by parent
  let capUntaxed = noOverflow(); // the account caps' part of it no income tax has been taken from
  let rateCeilingScale: number | null = null; // set when rate ceiling scales down contributions

  if (useRealContributions) {
    // Slots from per-account annual projections, pro-rated for year 0, plus the over-limit spill.
    const spill = paycheckYearSpill(contributionSpecs ?? [], overLimit);
    slots = getAllCategories()
      .filter(
        (cat) =>
          activeBaseYearContributions![cat] > 0 ||
          yearEmployerMatch[cat] > 0 ||
          spill.employee(cat) > 0,
      )
      .map((cat) => {
        const employeeContrib = roundToCents(
          Math.max(
            0,
            activeBaseYearContributions![cat] * proRate - lateYearCut[cat],
          ) + spill.employee(cat),
        );
        const irsLimit = yearLimits[cat];
        const rothFrac = configGetRothFraction(cat, config.taxSplits);
        const rothContrib = roundToCents(employeeContrib * rothFrac);
        const limits = {
          category: cat,
          irsLimit,
          effectiveLimit: isOverflowTarget(cat) ? 0 : irsLimit,
          employerMatch: yearEmployerMatch[cat],
        };
        return {
          ...limits,
          employeeContrib,
          rothContrib,
          traditionalContrib: roundToCents(employeeContrib - rothContrib),
          remainingSpace: remainingRoom(limits, employeeContrib),
          cappedByAccount: false,
          cappedByTaxType: false,
        };
      });
    ({ warnings: routeWarnings, overflow: specOverflow } = spill);
  } else if (contributionSpecs && capped) {
    // Per-account routing from DB specs, capped per person above.
    const routed = routeFromSpecs(
      contributionSpecs,
      capped,
      yearLimits,
      yearEmployerMatch,
      config,
      { over: overLimit, proRate },
    );
    slots = routed.slots;
    routeWarnings = routed.warnings;
    specOverflow = routed.overflow;
    capUntaxed = scaleOverflow(routed.capUntaxed, proRate);

    // Pro-rate a part year's spec-based employee money (routeFromSpecs computes full-year amounts).
    // Year 0 opened by January 15 has all its months, and a row can still hold less: checks
    // already paid, or a job that starts or ends in the year.
    for (const slot of slots) {
      // The part's cut (negative: more left than the months give); the tax parts follow its ratio.
      const cut = lateYearCut[slot.category];
      if (proRate === 1 && cut === 0) continue;
      const full = slot.employeeContrib;
      slot.employeeContrib = roundToCents(Math.max(0, full * proRate - cut));
      const partRatio =
        cut !== 0 && full > 0 ? slot.employeeContrib / full : proRate;
      slot.rothContrib = roundToCents(slot.rothContrib * partRatio);
      slot.traditionalContrib = roundToCents(
        slot.traditionalContrib * partRatio,
      );
      Object.assign(slot, proRatedPortfolioParts(slot, partRatio));
      slot.remainingSpace = remainingRoom(slot, slot.employeeContrib);
    }
    specOverflow = scaleOverflow(specOverflow, proRate);

    // The retirement-rate ceiling on the spec slots.
    const ceiling = applyRateCeiling(
      slots,
      contribution,
      projectedSalary,
      config,
      proRate,
      specOverflow,
    );
    rateCeilingScale = ceiling.scale;
    specOverflow = ceiling.specOverflow;
  } else {
    const routed =
      config.routingMode === "waterfall"
        ? routeWaterfall(
            targetContribution,
            config,
            yearLimits,
            yearEmployerMatch,
          )
        : routePercentage(
            targetContribution,
            config,
            yearLimits,
            yearEmployerMatch,
          );
    slots = routed.slots;
    routeWarnings = routed.warnings;
  }

  return { slots, routeWarnings, specOverflow, capUntaxed, rateCeilingScale };
}
