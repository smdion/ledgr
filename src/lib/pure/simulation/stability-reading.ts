/** A projection's spending-stability reading: the retirement years that spend, each draw, the
 *  strategy's target, spending and budget a rate a year. One rule for the Simulation
 *  (trial-run.ts) and the stability chart. */
import { spendingYears } from "../engine";
import { yearlyDraw, yearlyRate } from "../retirement/yearly-rate";
import type { EngineYearProjection, ProjectionInput } from "../engine/types";
import { deliveredSpending } from "../retirement/strategy-spending";
import { safeDivide } from "../../utils/math";

/** What the Simulation reads of a run's phases (the engine's, the same in every trial): its
 *  spending years, its first retirement year's index (none: past its end) and the index of the
 *  year its sustainable withdrawal reads (the first that spends, else the retirement year). */
export function runPhases(
  years: readonly EngineYearProjection[],
  input: Pick<ProjectionInput, "retirementYear" | "asOfDate">,
) {
  const spending = spendingYears(years);
  const retired = years.findIndex((y) => y.phase === "decumulation");
  const readYear = spending[0]?.year ?? input.retirementYear;
  return {
    spending,
    firstRetiredIndex: retired < 0 ? years.length : retired,
    sustainableIndex: readYear - input.asOfDate.getFullYear(),
  };
}

/** A year's stability ratio: what it drew or spent over its baseline. An unfunded year (the
 *  reading's `unfunded`) reads 0, whatever its baseline; a year with no baseline otherwise
 *  reads 1: it asked nothing, and got it. */
export function yearRatio(
  measured: number,
  baseline: number,
  unfunded: boolean,
) {
  return unfunded ? 0 : safeDivide(measured, baseline, 1);
}

export function stabilityReading(years: readonly EngineYearProjection[]) {
  return spendingYears(years).map((y) => ({
    row: y,
    /** The plan judge fails the year (`unmetNeedMaterial`): "vs strategy" and the deepest cut
     *  read it as 0; "vs budget" reads what it delivered. */
    unfunded: y.unmetNeedMaterial === true,
    /** What the year drew, as a rate a year (the strategy view's measure). */
    draw: yearlyDraw(y),
    /** The strategy's own target draw for the year, not capped at the balance (the strategy
     *  view's baseline, for every strategy). */
    target: yearlyRate(y.grossedUpNeed, y.proRateFraction),
    /** What the year delivered to spend, and the year's budget (the budget view). */
    spending: yearlyRate(deliveredSpending(y), y.proRateFraction),
    budget: yearlyRate(y.budgetOnlyExpenses, y.proRateFraction),
  }));
}
