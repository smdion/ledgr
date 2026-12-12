import {
  COAST_FIRE_ALREADY,
  COAST_FIRE_NOT_REACHABLE,
  coastFireBaselineOnly,
  RETIRED_PLAN_FAILS,
} from "@/lib/config/display-labels";
import type { RouterOutputs } from "@/lib/trpc";

type CoastFireReading = RouterOutputs["projection"]["readings"]["getCoastFire"];

/** The Coast FIRE reading's headline, as one line of text. */
export function coastFireLabel({ verdict, when }: CoastFireReading): string {
  switch (verdict.kind) {
    case "none":
      return "—";
    case "notReachable":
      return verdict.why === "retiredPlanFails"
        ? RETIRED_PLAN_FAILS
        : COAST_FIRE_NOT_REACHABLE;
    case "baseline":
      return coastFireBaselineOnly(when);
    case "already":
      return COAST_FIRE_ALREADY;
    case "age":
    case "stopTodayFails":
      return when && when !== "today" ? when.label : "—";
  }
}

/** The Simulation's own answer, or that it hasn't run; nothing when it isn't set up. */
export function coastFireSimulatedNote({
  simulated,
  simulatedAnswer,
}: CoastFireReading): string {
  if ("absent" in simulated)
    return simulated.absent === "notRun" ? "(simulated: not run yet)" : "";
  const answer =
    simulatedAnswer === "today"
      ? COAST_FIRE_ALREADY
      : simulatedAnswer === "unreachable"
        ? COAST_FIRE_NOT_REACHABLE
        : simulatedAnswer === "retiredPlanFails"
          ? RETIRED_PLAN_FAILS
          : (simulatedAnswer?.label ?? "—");
  return `(simulated: ${answer})`;
}
