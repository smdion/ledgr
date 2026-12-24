/** Each earner's last paid year: what a contribution row that follows pay carries into retirement. */
import { safeDivide } from "../../../utils/math";
import { type LimitGrowth, rowLimitGrowth } from "../contribution-projection";
import type { ContributionSpec } from "../types/contribution-spec";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

type PayContext = Pick<ProjectionContext, "input" | "hasPerPersonSalary">;
type PaidYears = Pick<ProjectionLoopState, "lastPaidYears">;

/** A person's base-year pay, when pay is tracked per person. */
const ownBasePay = (ctx: PayContext, personId: number | null | undefined) =>
  ctx.hasPerPersonSalary && personId != null
    ? ctx.input.salaryByPerson?.[personId]
    : undefined;

/** Records a paid year (a working year, or a retirement year's work months) for each person paid
 *  in it, and for the household (null). */
export function recordPaidYear(
  ctx: PayContext,
  state: PaidYears,
  setup: Pick<
    PreYearSetup,
    | "year"
    | "isAccumulation"
    | "workShare"
    | "workMonths"
    | "effectiveSalary"
    | "effectiveSalaryByPerson"
  >,
): void {
  const { year, effectiveSalary, effectiveSalaryByPerson } = setup;
  if (!setup.isAccumulation && setup.workShare <= 0) return;
  // A retirement year pays only the earners with work months in it.
  const paid = (personId: number) => {
    const months = setup.workMonths?.[personId];
    return setup.isAccumulation || (months !== undefined && months > 0);
  };
  for (const [personId, pay] of effectiveSalaryByPerson) {
    const base = ownBasePay(ctx, personId);
    if (pay > 0 && base && paid(personId))
      state.lastPaidYears.set(personId, { year, growth: pay / base });
  }
  if (effectiveSalary > 0)
    state.lastPaidYears.set(null, {
      year,
      growth: safeDivide(effectiveSalary, ctx.input.currentSalary, 1),
    });
}

/** A pay-following row's growth in a retirement year over its base-year money: its owner's pay
 *  growth to their last paid year (the household's, with no pay of their own tracked), then its
 *  limit's growth since. With no paid year in the plan, its limit's growth (`lgf`). */
export function carriedPayGrowth(
  ctx: PayContext,
  state: PaidYears,
  spec: Pick<ContributionSpec, "personId" | "category" | "hsaCoverageType">,
  lgf: LimitGrowth,
): number {
  const owner = ownBasePay(ctx, spec.personId) ? spec.personId! : null;
  const last = state.lastPaidYears.get(owner);
  if (!last) return lgf(spec);
  const growthThen = rowLimitGrowth(ctx.input, last.year)(spec);
  return last.growth * safeDivide(lgf(spec), growthThen, 1);
}
