/** The spec-based routing path: a year's specs capped per person (`capSpecs`),
 *  the slot limits and the slots routed from them (`routeFromSpecs`). */
import type { ContributionSpec } from "./types/contribution-spec";
import type { ProjectionInput } from "./types/projection-result";
import type { AccumulationSlot } from "./types/routing";
import type { AccountCategory } from "../../config/account-types";
import type { ProjectionReason } from "../../config/projection-notes";
import { roundToCents, safeDivide, sumBy } from "../../utils/math";
import {
  getAllCategories,
  categoriesWithIrsLimit,
  buildCategoryRecord,
  isRetirementMoney,
  isTaxFree,
  getLimitGroup,
} from "../../config/account-types";
import {
  skipsIncomeTax,
  type CappedSpecs,
  type YearCapInput,
} from "./spec-caps";
import { capAtRoom } from "./maximize-rows";
import { OVERFLOW_TOLERANCE } from "../../constants";
import { yearIrsLimits } from "../tax/stored-tax-year";
import { configuredMoney, projectSpecAmount } from "./contribution-projection";
import { remainingRoom } from "./contribution-routing";

type CapYearInput = Pick<ProjectionInput, "irsLimitCaps" | "limitGrowthRate">;
type YearLimits = YearCapInput["ctx"]["limits"];

/** Each year's grown limits, kept per caps object at its latest growth rate: every trial of a run
 *  reads the same ones. Callers only read them. */
const limitsOfCaps = new WeakMap<
  ProjectionInput["irsLimitCaps"],
  { rate: number; byYear: Map<number, YearLimits> }
>();

function grownLimits(
  { irsLimitCaps, limitGrowthRate: rate }: CapYearInput,
  year: number,
): YearLimits {
  let kept = limitsOfCaps.get(irsLimitCaps);
  if (kept?.rate !== rate) {
    kept = { rate, byYear: new Map() };
    limitsOfCaps.set(irsLimitCaps, kept);
  }
  let limits = kept.byYear.get(year);
  if (!limits) {
    limits = yearIrsLimits(irsLimitCaps, year, rate).limits;
    kept.byYear.set(year, limits);
  }
  return limits;
}

/** A projected year's cap context: its tax year, filing status and its own stored year's IRS
 *  limits (`yearIrsLimits`), grown at the limit growth rate from that year, never backward. */
export const yearCapContext = (
  input: CapYearInput,
  year: number,
): YearCapInput["ctx"] => ({
  taxYear: year,
  filingStatus: input.irsLimitCaps.filingStatus,
  limits: grownLimits(input, year),
});

/** What one year's `capSpecs` runs on: the specs' amounts and the year's caps. */
export type YearCapRun = {
  amounts: Parameters<typeof capSpecs>[1];
  year: YearCapInput;
};

/**
 * Cap one year's projected spec amounts per person through the shared
 * contribution-caps module (spec index = row id).
 */
export function capSpecs(
  specs: readonly ContributionSpec[],
  amounts: {
    projectedSalary: number;
    salaryBase: number;
    limitGrowthFactor: Parameters<
      typeof projectSpecAmount
    >[1]["limitGrowthFactor"];
    personPay?: {
      projected: ReadonlyMap<number, number>;
      base: ReadonlyMap<number, number>;
    };
  },
  year: YearCapInput,
): CappedSpecs {
  // As configured (a maximize row at its room): the limits cut it here, and the cut stays in the pay.
  return capAtRoom(specs, configuredMoney(specs, amounts), year);
}

/**
 * Each category's slot limit: its group's household limit (shared limits counted once) split by
 * employee money, with leftover room going to the group's own category.
 */
export function slotLimits(
  groupLimits: ReadonlyMap<string, number>,
  employeeByCategory: Partial<Record<AccountCategory, number>>,
): Record<AccountCategory, number> {
  const out = buildCategoryRecord(() => 0);
  const byGroup = new Map<string, AccountCategory[]>();
  for (const cat of categoriesWithIrsLimit()) {
    const group = getLimitGroup(cat)!;
    byGroup.set(group, [...(byGroup.get(group) ?? []), cat]);
  }
  for (const [group, cats] of byGroup) {
    const limit = groupLimits.get(group) ?? 0;
    const leader = cats.find((c) => c === group) ?? cats[0]!;
    const money = (c: AccountCategory) =>
      Math.max(0, employeeByCategory[c] ?? 0);
    const total = sumBy(cats, money);
    for (const c of cats)
      out[c] = roundToCents(
        total >= limit && total > 0
          ? (limit * money(c)) / total
          : c === leader
            ? limit - (total - money(leader))
            : money(c),
      );
  }
  return out;
}

/** A note per IRS-limited category whose limits cut a dollar or more off the specs' year (`over`, in
 *  spec order: partOverLimit), naming their owners. The money cut isn't saved: it stays in the pay. */
export function overLimitNotes(
  specs: readonly ContributionSpec[],
  over: readonly number[],
): ProjectionReason[] {
  const amount = buildCategoryRecord(() => 0);
  const owners = buildCategoryRecord(() => new Set<string | null>());
  specs.forEach((spec, i) => {
    if (over[i]! <= 0) return;
    amount[spec.category] += over[i]!;
    owners[spec.category].add(spec.ownerName ?? null);
  });
  return categoriesWithIrsLimit()
    .map((category) => ({
      kind: "contributions-over-irs-limit" as const,
      category,
      owners: [...owners[category]],
      over: roundToCents(amount[category]),
    }))
    .filter((note) => note.over >= OVERFLOW_TOLERANCE);
}

/** The share of each category's `money` (per spec in spec order) income tax skips. */
export function untaxedShares(
  specs: readonly ContributionSpec[],
  money: readonly number[],
) {
  const all = buildCategoryRecord(() => 0);
  const untaxed = buildCategoryRecord(() => 0);
  specs.forEach((spec, i) => {
    all[spec.category] += money[i]!;
    if (skipsIncomeTax(spec)) untaxed[spec.category] += money[i]!;
  });
  return buildCategoryRecord((c) => safeDivide(untaxed[c], all[c]));
}

/** The slots of a year's IRS-capped specs (capSpecs), one per category with money. */
export function routeFromSpecs(
  specs: readonly ContributionSpec[],
  capped: CappedSpecs,
  yearLimits: Record<AccountCategory, number>,
  employerMatch: Record<AccountCategory, number>,
): AccumulationSlot[] {
  const employee = buildCategoryRecord(() => 0);
  const roth = buildCategoryRecord(() => 0);
  const portfolio = buildCategoryRecord(() => 0);
  const portfolioRoth = buildCategoryRecord(() => 0);

  specs.forEach((spec, i) => {
    const c = capped.capped[i]!;
    employee[spec.category] += c.cappedAnnual;
    if (isTaxFree(spec.taxTreatment)) roth[spec.category] += c.cappedAnnual;
    if (!isRetirementMoney(spec.parentCategory)) {
      portfolio[spec.category] += c.cappedAnnual;
      if (isTaxFree(spec.taxTreatment))
        portfolioRoth[spec.category] += c.cappedAnnual;
    }
  });

  const slots: AccumulationSlot[] = [];
  for (const cat of getAllCategories()) {
    const emp = employee[cat];
    const match = employerMatch[cat];
    if (emp <= 0 && match <= 0) continue;
    const irsLimit = yearLimits[cat];
    const rothContrib = roundToCents(roth[cat]);
    // Portfolio's part of each tax part, no more than the part holds in whole cents.
    const keptRoth = roundToCents(portfolioRoth[cat]);
    const keptTraditional = roundToCents(
      Math.min(
        portfolio[cat] - portfolioRoth[cat],
        roundToCents(emp) - rothContrib,
      ),
    );
    slots.push({
      category: cat,
      irsLimit,
      employerMatch: match,
      employeeContrib: roundToCents(emp),
      rothContrib,
      traditionalContrib: roundToCents(emp - rothContrib),
      remainingSpace: remainingRoom(
        { category: cat, irsLimit, employerMatch: match },
        emp,
      ),
      cappedByTaxType: false,
      portfolioContrib: roundToCents(keptRoth + keptTraditional),
      portfolioRothContribution: keptRoth,
    });
  }
  return slots;
}
