import type { AccumulationSlot } from "../types/routing";
import { roundToCents } from "../../../utils/math";
import {
  type AccountCategory,
  buildCategoryRecord,
  getAllCategories,
  getRothFraction as configGetRothFraction,
} from "../../../config/account-types";
import type { resolveAccumulationConfig } from "../override-resolution";
import { remainingRoom } from "../contribution-routing";
import {
  routeFromSpecs,
  capSpecs,
  slotLimits,
  overLimitNotes,
  yearCapContext,
  type YearCapRun,
} from "../spec-routing";
import type { ContributionState } from "@/lib/pure/contributions/contribution-state";
import { applyRateCeiling, portfolioPart } from "./rate-ceiling";
import type {
  yearContributionTarget,
  partYearBasis,
} from "./contribution-target";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** What sizes a year's slots: its rows, or year 0's paycheck amounts, and its employer match. */
type YearBasis = {
  contributionSpecs: ProjectionLoopState["contributionSpecs"];
  useRealContributions: ReturnType<
    typeof partYearBasis
  >["useRealContributions"];
  activeBaseYearContributions: ProjectionLoopState["activeBaseYearContributions"];
  yearEmployerMatch: Record<AccountCategory, number>;
};

/** The specs capped per person, and the year's IRS limit per slot. */
export function yearContributionLimits(
  input: Pick<ProjectionContext["input"], "irsLimitCaps" | "limitGrowthRate">,
  sized: YearBasis & {
    year: number;
    /** The year's pay and the plan's first, which size its rows. */
    amounts: YearCapRun["amounts"];
    wagesByPerson: YearCapRun["year"]["wagesByPerson"];
    employerWeight: ReturnType<typeof yearContributionTarget>["employerWeight"];
  },
) {
  const { contributionSpecs, useRealContributions } = sized;
  // IRS limits: the year's own stored limits, grown at the limit growth rate;
  // the specs are capped per person (ages at Dec 31 of this year), and the
  // slot limits come from the household's group limits, once each.
  const capRun: YearCapRun = {
    amounts: sized.amounts,
    year: {
      ctx: yearCapContext(input, sized.year),
      people: input.irsLimitCaps.people,
      employerMatch: sized.yearEmployerMatch,
      employerWeight: sized.employerWeight,
      wagesByPerson: sized.wagesByPerson,
    },
  };
  const specs = contributionSpecs ?? [];
  const capped = capSpecs(specs, capRun.amounts, capRun.year);
  const cappedByCategory = buildCategoryRecord(() => 0);
  specs.forEach((spec, i) => {
    cappedByCategory[spec.category] += capped.capped[i]!.cappedAnnual;
  });
  const yearLimits = slotLimits(
    capped.groupLimits,
    useRealContributions
      ? sized.activeBaseYearContributions!
      : cappedByCategory,
  );

  return { capped, yearLimits, capRun };
}

/** The year's contribution slots: year 0's from the paycheck, any other's from its specs (with
 *  none, only employer money). */
export function routeYearSlots(
  sized: YearBasis & {
    config: ReturnType<typeof resolveAccumulationConfig>;
    capped: ReturnType<typeof yearContributionLimits>["capped"];
    yearLimits: ReturnType<typeof slotLimits>;
    contribution: ContributionState;
    projectedSalary: number;
    proRate: number;
    lateYearCut: Record<AccountCategory, number>;
    /** What the limits took off each spec in the part (partOverLimit). */
    overLimit: readonly number[];
  },
) {
  const { useRealContributions, activeBaseYearContributions } = sized;
  const { yearEmployerMatch, yearLimits, capped, config } = sized;
  const { proRate, lateYearCut } = sized;
  const specs = sized.contributionSpecs ?? [];
  const routeWarnings = overLimitNotes(specs, sized.overLimit);
  let slots: AccumulationSlot[];
  let rateCeilingScale: number | null = null; // set when rate ceiling scales down contributions

  if (useRealContributions) {
    // Slots from per-account annual projections, pro-rated for year 0.
    slots = getAllCategories()
      .filter(
        (cat) =>
          activeBaseYearContributions![cat] > 0 || yearEmployerMatch[cat] > 0,
      )
      .map((cat) => {
        const employeeContrib = roundToCents(
          Math.max(
            0,
            activeBaseYearContributions![cat] * proRate - lateYearCut[cat],
          ),
        );
        const irsLimit = yearLimits[cat];
        const rothFrac = configGetRothFraction(cat, config.taxSplits);
        const rothContrib = roundToCents(employeeContrib * rothFrac);
        const limits = {
          category: cat,
          irsLimit,
          employerMatch: yearEmployerMatch[cat],
        };
        return {
          ...limits,
          employeeContrib,
          rothContrib,
          traditionalContrib: roundToCents(employeeContrib - rothContrib),
          remainingSpace: remainingRoom(limits, employeeContrib),
        };
      });
  } else {
    // Per-account routing from DB specs, capped per person above.
    slots = routeFromSpecs(specs, capped, yearLimits, yearEmployerMatch);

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
      slot.portfolioContrib = roundToCents(portfolioPart(slot) * partRatio);
      slot.remainingSpace = remainingRoom(slot, slot.employeeContrib);
    }

    // The retirement-rate ceiling on the spec slots.
    rateCeilingScale = applyRateCeiling(
      slots,
      sized.contribution,
      sized.projectedSalary,
      config,
      proRate,
    );
  }

  return { slots, routeWarnings, rateCeilingScale };
}
