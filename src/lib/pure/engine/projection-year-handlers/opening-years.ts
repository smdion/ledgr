/** The plan's opening year, whose senior deduction phases out on the year's own MAGI. */
import { yearMagi } from "@/lib/pure/tax/year-income";
import { safeDivide } from "../../../utils/math";
import { yearTaxRates } from "../bracket-growth";
import { deductionsOnMagi } from "./deductions-on-magi";
import { buildProjectionState } from "./state";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** A run whose deduction is within this of the one its MAGI gives is settled. */
const SETTLED = 0.01;
/** A year whose MAGI jumps can have no settled deduction: the closest of these runs stands. */
const MAX_RUNS = 6;

/** Runs the plan's years through the first that records its tax year (a year 0 with no months left
 *  records none), again until its senior deduction is the one its own MAGI gives (Schedule 1-A
 *  line 1). Its draw pays the tax the deduction lowers, so each sets the other. */
export function runOpeningYears(
  contextOf: (yearIndex: number) => ProjectionContext,
  runYear: (state: ProjectionLoopState, yearIndex: number) => void,
): { state: ProjectionLoopState; next: number } {
  const ctx = contextOf(0);
  const seniorDeductionOn = (yearIndex: number, magi: number) => {
    const { input } = contextOf(yearIndex);
    const year = input.asOfDate.getFullYear() + yearIndex;
    const age = input.currentAge + yearIndex;
    const taxRates = yearTaxRates(
      input.decumulationDefaults.distributionTaxRates,
      year,
    );
    return deductionsOnMagi(input, { year, age, taxRates }, magi)
      .seniorDeduction;
  };

  let taken = seniorDeductionOn(0, 0);
  // The highest deduction run that came out too low, and the lowest that came out too high.
  let [low, high] = [-Infinity, Infinity];
  let before: { taken: number; gap: number } | undefined;
  let closest:
    { gap: number; ran: ReturnType<typeof runOpeningYears> } | undefined;
  for (let run = 1; ; run++) {
    const state = buildProjectionState(ctx.input, ctx);
    state.openingSeniorDeduction = taken;
    let next = 0;
    while (next < ctx.yearsToProject && state.taxYears.size === 0)
      runYear(state, next++);
    const [income] = state.taxYears.values();
    if (!income) return { state, next };
    const opening = next - 1;
    const due = seniorDeductionOn(opening, yearMagi(income));
    const gap = due - taken;
    if (!closest || Math.abs(gap) < Math.abs(closest.gap))
      closest = { gap, ran: { state, next } };
    if (Math.abs(closest.gap) < SETTLED || run === MAX_RUNS) return closest.ran;
    if (gap > 0) low = taken;
    else high = taken;
    // The gap is near a straight line in the deduction, so the last two runs find where it ends.
    const step = before
      ? safeDivide(gap * (taken - before.taken), before.gap - gap, gap)
      : gap;
    before = { taken, gap };
    const most = seniorDeductionOn(opening, 0);
    const aim = Math.min(most, Math.max(0, taken + step));
    taken =
      aim > low && aim < high
        ? aim
        : (Math.max(0, low) + Math.min(most, high)) / 2;
  }
}
