/**
 * The one judge of "does this plan work": it fails in the first retirement year with material
 * unmet spending, or with retirement money gone while a later year still has spending due
 * (Portfolio money never counts). Survival only; callers add extra tests on top.
 */
import { gapUnmetNeedMaterial } from "../engine/gap-year-draw";
import { moneyGone, stillDue } from "../engine";
import type { EngineDecumulationYear, ProjectionResult } from "../engine/types";

/** Why a plan failed: `depleted` (retirement money ran out) or `shortfall` (spending unmet while
 *  retirement money remained, held back by a yearly cap). */
export type PlanFailureReason = "depleted" | "shortfall";

type PlanOutcome =
  | {
      succeeded: true;
      failureAge: null;
      failureYear: null;
      failureReason: null;
    }
  | {
      succeeded: false;
      failureAge: number;
      failureYear: number;
      failureReason: PlanFailureReason;
    };

const SUCCEEDED: PlanOutcome = {
  succeeded: true,
  failureAge: null,
  failureYear: null,
  failureReason: null,
};

export function assessPlan(
  result: Pick<ProjectionResult, "projectionByYear">,
): PlanOutcome {
  // Pay short of spending, or a one-time expense due, and no reachable money to pay it, before retirement.
  for (const y of result.projectionByYear) {
    if (
      y.phase === "accumulation" &&
      [y.gapDraw, y.oneTimeExpense].some(
        (draw) => draw && gapUnmetNeedMaterial(draw),
      )
    )
      return {
        succeeded: false,
        failureAge: y.age,
        failureYear: y.year,
        failureReason: "shortfall",
      };
  }
  const years = result.projectionByYear.filter(
    (y): y is EngineDecumulationYear => y.phase === "decumulation",
  );
  for (const [i, y] of years.entries()) {
    if (y.unmetNeedMaterial)
      return {
        succeeded: false,
        failureAge: y.age,
        failureYear: y.year,
        failureReason: moneyGone(y) ? "depleted" : "shortfall",
      };
    // Out of money with spending still to fund in a later year: the plan
    // runs out here. With nothing left to fund (a final-year spend-down,
    // or Social Security / a pension covering everything after), it held.
    if (moneyGone(y) && years.slice(i + 1).some(stillDue))
      return {
        succeeded: false,
        failureAge: y.age,
        failureYear: y.year,
        failureReason: "depleted",
      };
  }
  return SUCCEEDED;
}

/** The most common failure reason among failing trials (ties: depleted).
 *  Null when nothing failed. */
export function dominantFailureReason(
  rates: Record<PlanFailureReason, number>,
): PlanFailureReason | null {
  const order: PlanFailureReason[] = ["depleted", "shortfall"];
  const best = order.reduce((a, b) => (rates[b] > rates[a] ? b : a));
  return rates[best] > 0 ? best : null;
}

/** How a failed plan reads in text, by reason, its year written by `yearText` ("runs out in
 *  2052 (Alex 79, Sam 75)"). Null when the plan holds. */
export function describePlanFailure(
  outcome: PlanOutcome,
  yearText: (year: number) => string,
): string | null {
  if (outcome.succeeded) return null;
  const when = yearText(outcome.failureYear);
  switch (outcome.failureReason) {
    case "depleted":
      return `runs out in ${when}`;
    case "shortfall":
      return `can't fully fund spending in ${when}`;
  }
}
