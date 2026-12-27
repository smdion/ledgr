/** A year's employer match, spec by spec, when pay is known per person. */
import {
  type AccountCategory,
  isPortfolioParent,
  moneyParent,
} from "../../../config/account-types";
import { safeDivide } from "../../../utils/math";
import type { ContributionSpec } from "../types/contribution-spec";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

type SpecMatch = (spec: ContributionSpec) => number;

/** Each spec's match: its share of the category's base-year match grown with its own person's
 *  pay, not the household rate (raises differ, and someone may be away), times its part year;
 *  none where a pause stops it. */
export function specMatchOf(
  { input }: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  year: { partYearShare: SpecMatch; paused: boolean },
): SpecMatch {
  const payRatio = (personId: number | null | undefined) => {
    if (personId == null)
      return safeDivide(setup.effectiveSalary, input.currentSalary, 0);
    const pay = setup.effectiveSalaryByPerson.get(personId);
    const basePay = input.salaryByPerson?.[personId];
    // No pay on record: no match.
    if (pay === undefined || basePay === undefined) return 0;
    return safeDivide(pay, basePay, 0);
  };
  return (spec) =>
    spec.employerShare === undefined || (year.paused && pauseStopsMatch(spec))
      ? 0
      : spec.employerShare *
        (state.activeBaseYearEmployerMatch?.[spec.category] ??
          Math.max(0, state.activeEmployerMatchRateByCategory[spec.category]) *
            input.currentSalary) *
        payRatio(spec.personId) *
        year.partYearShare(spec);
}

/** Whether a pause stops the spec's match: Retirement money that depends on contributing. */
export const pauseStopsMatch = (spec: ContributionSpec) =>
  !isPortfolioParent(spec.parentCategory) &&
  spec.matchNeedsContribution !== false;

/** The specs' own match by category, then by the parent each spec's money belongs to. */
export function matchByParent(
  specs: readonly ContributionSpec[],
  matchOf: SpecMatch,
) {
  const byCategory = new Map<AccountCategory, Map<string, number>>();
  for (const spec of specs) {
    const match = matchOf(spec);
    if (match <= 0) continue;
    const parents = byCategory.get(spec.category) ?? new Map<string, number>();
    const parent = moneyParent(spec.parentCategory);
    parents.set(parent, (parents.get(parent) ?? 0) + match);
    byCategory.set(spec.category, parents);
  }
  return byCategory;
}
