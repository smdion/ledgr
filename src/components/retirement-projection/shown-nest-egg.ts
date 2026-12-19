/** One point of the nest egg reading as the hero and the Dashboard word it. */
import type { DollarBasis } from "@/lib/config/enum-values";
import type { simulatedOrBaseline } from "@/lib/pure/retirement/nest-egg-display";
import type { RouterOutputs } from "@/lib/trpc";

type Point = NonNullable<
  RouterOutputs["projection"]["readings"]["getNestEgg"]["atRetirement"]
>;

/** One point of the reading in the shown dollars, as a card words it: the Simulation's range
 *  with the fixed-return figure beside it, or that figure alone (`fixed` with no row at the age). */
export function shownNestEgg(
  point: Point,
  mode: DollarBasis,
  fixed = 0,
): ReturnType<typeof simulatedOrBaseline> {
  const key = mode === "nominal" ? "nominal" : "today";
  const baseline = point.baseline ? point.baseline[key] : fixed;
  const range = point.simulated?.[key];
  return range
    ? { kind: "simulated", ...range, baseline }
    : { kind: "baseline", baseline };
}
