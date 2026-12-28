/** What a working year still saves when its pay is short: a draw covers spending only, so saving the household can stop gives way first. */
import { isRetirementMoney } from "../../../config/account-types";
import { roundToCents, sumBy } from "../../../utils/math";
import { shortfallFloor } from "../gap-year-draw";
import type { ContributionSpec } from "../types/contribution-spec";
import type { AccumulationSlot } from "../types/routing";

/** Whether a short year's saving gives way: what the household pays itself, from the bank, and
 *  all Portfolio saving. Retirement saving taken from the paycheck goes on. */
const givesWay = (spec: ContributionSpec) =>
  spec.outsidePayroll === true || !isRetirementMoney(spec.parentCategory);

/** A spec's money scaled by `share` (every field that sizes it). */
function scaledSpec(spec: ContributionSpec, share: number): ContributionSpec {
  return {
    ...spec,
    value: spec.value * share,
    baseAnnual: spec.baseAnnual * share,
    ...(spec.configured && {
      configured: {
        value: spec.configured.value * share,
        baseAnnual: spec.configured.baseAnnual * share,
      },
    }),
    ...(spec.partYear && {
      partYear: Object.fromEntries(
        Object.entries(spec.partYear).map(([year, part]) => [
          year,
          part?.left === undefined
            ? part
            : {
                ...part,
                left: part.left * share,
                ...(part.over !== undefined && { over: part.over * share }),
              },
        ]),
      ),
    }),
    ...(spec.targetAnnual != null && {
      targetAnnual: spec.targetAnnual * share,
    }),
    // Employer money that needs the contribution (a stock plan's discount) is cut with it.
    ...(spec.employerShare !== undefined &&
      spec.matchNeedsContribution !== false && {
        employerShare: spec.employerShare * share,
      }),
    // A maximize row takes this share of its room; its weight among its peers stays.
    ...(spec.maximize && {
      maximize: { ...spec.maximize, part: spec.maximize.part * share },
    }),
  };
}

/** The most re-sizing passes: each leaves only the tax rate's share of the last overlap. */
const MAX_PASSES = 10;

/**
 * A working year draws for spending only, so the saving that gives way (`givesWay`, and the
 * brokerage ramp) is cut by the need it would add, every row by the same share; the year is
 * re-sized until the need is under the floor.
 */
export function fundGapYearSaving<Sized extends { slots: AccumulationSlot[] }>(
  specs: ContributionSpec[] | undefined,
  ramp: number,
  sized: Sized,
  resize: (specs: ContributionSpec[] | undefined) => Sized,
  needOf: (sized: Sized, ramp: number) => number,
) {
  type Funded = { specs: typeof specs; sized: Sized; ramp: number };
  const at = (share: number): Funded => {
    const cut = specs?.map((s) => (givesWay(s) ? scaledSpec(s, share) : s));
    return {
      specs: cut,
      sized: resize(cut),
      ramp: roundToCents(ramp * share),
    };
  };
  const saved = (year: Funded) =>
    roundToCents(sumBy(year.sized.slots, (s) => s.employeeContrib) + year.ramp);
  /** The year's need; 0 when its pay is short by less than the floor. */
  const shortBy = (year: Funded) => {
    const need = needOf(year.sized, year.ramp);
    return need < shortfallFloor(need) ? 0 : need;
  };

  const full: Funded = { specs, sized, ramp };
  const canCut = ramp > 0 || specs?.some(givesWay) === true;
  if (!canCut || shortBy(full) === 0) return { ...full, skipped: 0 };
  // What is saved with all of it stopped. Short even then: none of it is saved.
  const stopped = at(0);
  const rest = saved(stopped);
  let year = shortBy(stopped) > 0 ? stopped : full;
  let share = 1;
  for (let pass = 0; year !== stopped && pass < MAX_PASSES; pass++) {
    const need = shortBy(year);
    const kept = saved(year) - rest;
    if (need === 0 || kept <= 0) break;
    share *= Math.max(0, kept - need) / kept;
    year = at(share);
  }
  return { ...year, skipped: roundToCents(saved(full) - saved(year)) };
}
