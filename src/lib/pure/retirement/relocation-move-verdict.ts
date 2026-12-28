/** The one verdict on a relocation move, read by viable-now, the earliest safe move and the move
 *  year's banner. A move is a choice, so it is held to more than the plan: its purchases must be
 *  paid from open money. */
import type { MoveProblem } from "@/lib/config/relocation-reasons";
import type { ProjectionResult } from "@/lib/pure/engine/types";
import { yearPenalty } from "@/lib/pure/accounts/early-withdrawal-penalty";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";

/** What is wrong with the move in `moveYear` that `run` makes; null when it works. A draw takes
 *  locked money last, so a penalty in a year that pays for a purchase means open money didn't
 *  cover the year with it. */
export function moveProblem(
  run: Pick<ProjectionResult, "projectionByYear">,
  moveYear: number,
  purchaseImpactByYear: ReadonlyMap<number, number>,
): MoveProblem | null {
  if (!assessPlan(run).succeeded) return "plan-fails";
  const paid = new Set(
    [...purchaseImpactByYear]
      .filter(([year, net]) => year >= moveYear && net < 0)
      .map(([year]) => year),
  );
  const drawsLocked = run.projectionByYear.some(
    (y) => paid.has(y.year) && yearPenalty(y) !== null,
  );
  return drawsLocked ? "purchase-draws-locked-money" : null;
}
