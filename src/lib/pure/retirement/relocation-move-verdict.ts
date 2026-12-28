/** The one verdict on a relocation move, read by viable-now, the earliest safe move and the move
 *  year's banner. A move is a choice, so it is held to more than the plan: it may not add an
 *  early-withdrawal penalty. */
import type { MoveProblem } from "@/lib/config/relocation-reasons";
import type { ProjectionResult } from "@/lib/pure/engine/types";
import { addsPenalty } from "@/lib/pure/accounts/early-withdrawal-penalty";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";

type Run = Pick<ProjectionResult, "projectionByYear">;

/** What is wrong with the move in `moveYear` that `run` makes; null when it works. `stay` is the
 *  run with no move: a penalty it pays too isn't the move's. The first year with more penalty than
 *  staying names the cause: a purchase paid that year, else the living costs. */
export function moveProblem(
  run: Run,
  stay: Run,
  moveYear: number,
  purchaseImpactByYear: ReadonlyMap<number, number>,
): MoveProblem | null {
  if (!assessPlan(run).succeeded) return "plan-fails";
  const stayYears = new Map(stay.projectionByYear.map((y) => [y.year, y]));
  const penalized = run.projectionByYear.find((y) => {
    const stayed = stayYears.get(y.year);
    return y.year >= moveYear && stayed && addsPenalty(y, stayed);
  });
  if (!penalized) return null;
  const purchase = purchaseImpactByYear.get(penalized.year);
  return purchase !== undefined && purchase < 0
    ? "purchase-draws-locked-money"
    : "living-costs-draw-locked-money";
}
