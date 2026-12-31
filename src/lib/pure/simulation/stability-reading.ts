/** A projection's spending-stability reading: the retirement years that spend, each one's
 *  spending and budget a rate a year. One rule for the Simulation (trial-run.ts) and the
 *  stability chart. */
import { spendingYears } from "../engine";
import { yearlyRate } from "../retirement/yearly-rate";
import type { EngineYearProjection, ProjectionInput } from "../engine/types";
import { spendingAgainstBudget } from "../retirement/strategy-spending";
import { safeDivide } from "../../utils/math";

/** What the Simulation reads of a run's phases (the engine's, the same in every trial): its
 *  spending years, its first retirement year's index (none: past its end) and the index of the
 *  year its sustainable withdrawal reads (the first that spends, else the retirement year). */
export function runPhases(
  years: readonly EngineYearProjection[],
  input: Pick<ProjectionInput, "withdrawalsStartYear" | "asOfDate">,
) {
  const spending = spendingYears(years);
  const retired = years.findIndex((y) => y.phase === "decumulation");
  const readYear = spending[0]?.year ?? input.withdrawalsStartYear;
  return {
    spending,
    firstRetiredIndex: retired < 0 ? years.length : retired,
    sustainableIndex: readYear - input.asOfDate.getFullYear(),
  };
}

/** A year's stability ratio: what it spent over its budget. A year with no budget reads 1: it
 *  asked nothing, and got it. */
export function yearRatio(spending: number, budget: number) {
  return safeDivide(spending, budget, 1);
}

export function stabilityReading(years: readonly EngineYearProjection[]) {
  return spendingYears(years).map((y) => {
    const { spending, budget } = spendingAgainstBudget(y);
    return {
      row: y,
      /** The plan judge fails the year's spending: the deepest cut reads it as 0; "vs budget"
       *  reads what it delivered. A year short of only its one-time expense is funded. */
      unfunded:
        y.unmetNeedMaterial === true && y.oneTimeExpense?.aloneUnmet !== true,
      /** What the year delivered to spend, and the year's budget. */
      spending: yearlyRate(spending, y.proRateFraction),
      budget: yearlyRate(budget, y.proRateFraction),
    };
  });
}
