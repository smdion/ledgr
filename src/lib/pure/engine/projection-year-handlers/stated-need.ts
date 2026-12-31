/**
 * The household's stated need for the first decumulation year, in that
 * year's dollars, before any spending strategy adjusts it: what Coast FIRE
 * tests the first year's actual spending against.
 */
import { roundToCents } from "../../../utils/math";
import { MONTHS_PER_YEAR } from "../../../constants";
import { planMonthsLeft } from "@/lib/pure/household/household-timeline";
import type { ProjectionInput } from "../types/projection-result";
import type { ProjectionContext, ProjectionLoopState } from "./types";
import { isWorkingYear } from "./year-phase";

/** The run's dates a year's share reads. */
type RunDates = Pick<
  ProjectionInput,
  "asOfDate" | "withdrawalsStartYear" | "retirementYearWorkMonths"
>;

/** Year 0's share of its year: its months left in the plan. */
export const firstYearShare = ({ asOfDate }: Pick<RunDates, "asOfDate">) =>
  planMonthsLeft(asOfDate) / MONTHS_PER_YEAR;

/** The share of its year a retirement year has in the plan (UD-01), what it grows for: year 0 its
 *  months left, every other year all of it. */
export const yearPlanShare = (
  isAccumulation: boolean,
  yearIndex: number,
  ctx: Pick<ProjectionContext, "firstYearFraction">,
) => (!isAccumulation && yearIndex === 0 ? ctx.firstYearFraction : 1);

/** Each earner's work months (personId → months) in the plan's `withdrawalsStartYear`, year 0's
 *  inside its months left (UD-02): `retirementYearWorkMonths`; absent in any other year. */
const splitYearWorkMonths = (
  isAccumulation: boolean,
  yearIndex: number,
  { input }: { input: RunDates },
) =>
  !isAccumulation &&
  input.asOfDate.getFullYear() + yearIndex === input.withdrawalsStartYear
    ? input.retirementYearWorkMonths
    : undefined;

/** The share of its year a plan year spends, its retired months in the plan (growth reads
 *  `yearPlanShare`): a retirement year's months in the plan (year 0's months left, UD-01) after
 *  the last earner's work months (UD-02); every other year all of it. */
export const yearSpendingShare = (
  isAccumulation: boolean,
  yearIndex: number,
  ctx: Pick<ProjectionContext, "firstYearFraction"> & { input: RunDates },
) => {
  const planShare = yearPlanShare(isAccumulation, yearIndex, ctx);
  const work = splitYearWorkMonths(isAccumulation, yearIndex, ctx);
  if (work === undefined) return planShare;
  const planMonths = Math.round(planShare * MONTHS_PER_YEAR);
  const worked = Math.max(0, ...Object.values(work));
  return (planMonths - worked) / MONTHS_PER_YEAR;
};

/** The share of `year` a run is retired in, for a cost a caller dates itself: 0 in a working
 *  year, else the share the engine's own spending covers. */
export const retiredShareOfYear = (input: RunDates, year: number) =>
  isWorkingYear(input, year)
    ? 0
    : yearSpendingShare(false, year - input.asOfDate.getFullYear(), {
        firstYearFraction: firstYearShare(input),
        input,
      });

/** A year's shares, as pre-year setup records them: `spendingShare`, `planShare`, `workShare`, a
 *  retirement year's work months, its months in the plan not retired (UD-02), 0 in any other year
 *  (its contribution share, contributionPart, reads it), and each earner's `workMonths` (pay). */
export const yearShares = (
  isAccumulation: boolean,
  yearIndex: number,
  ctx: Pick<ProjectionContext, "firstYearFraction" | "input">,
) => {
  const spendingShare = yearSpendingShare(isAccumulation, yearIndex, ctx);
  const planShare = yearPlanShare(isAccumulation, yearIndex, ctx);
  const workMonths = splitYearWorkMonths(isAccumulation, yearIndex, ctx);
  const workShare = planShare - spendingShare;
  return {
    spendingShare,
    planShare,
    workShare,
    ...(workMonths && { workMonths }),
  };
};

/** A year's return for its share of the year (UD-01): a retired year 0 grows only for its months
 *  left, (1 + rate)^share − 1; a whole year at its rate. Its share is `yearPlanShare`. */
export const shareOfYearReturn = (rate: number, share: number) =>
  share < 1 ? Math.pow(1 + rate, share) - 1 : rate;

/** The stated need, once, in the first retirement year that spends (firstSpendingYear's): the
 *  budget the loop seeded, after this year's override and any loan ending, times the year's
 *  share, as it spends its share (UD-01). */
export function recordStatedNeed(
  state: ProjectionLoopState,
  ctx: ProjectionContext,
  yearIndex: number,
): void {
  const share = yearSpendingShare(false, yearIndex, ctx);
  // Once, in the year firstSpendingYear names: the first retirement year with a share.
  if (state.firstDecumulationYearStatedNeed !== null || share === 0) return;
  state.firstDecumulationYearStatedNeed = roundToCents(
    state.budgetOnlyExpenses * share,
  );
}
