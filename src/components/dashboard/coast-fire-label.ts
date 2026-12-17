import {
  COAST_FIRE_ALREADY,
  COAST_FIRE_NOT_REACHABLE,
  coastFireBaselineOnly,
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_RUN_LABELS } from "@/lib/config/display-labels/simulation-runs";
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
      return coastFireBaselineOnly(when, verdict.answer);
    case "already":
      return COAST_FIRE_ALREADY;
    case "retiredPlanHolds":
      return RETIRED_PLAN_HOLDS;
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
    return simulated.absent === "notRun"
      ? `(${SIMULATION_RUN_LABELS.notRun.toLowerCase()})`
      : "";
  const answer =
    simulatedAnswer === "today"
      ? COAST_FIRE_ALREADY
      : simulatedAnswer === "unreachable"
        ? COAST_FIRE_NOT_REACHABLE
        : simulatedAnswer === "retiredPlanFails"
          ? RETIRED_PLAN_FAILS
          : simulatedAnswer === "retiredPlanHolds"
            ? RETIRED_PLAN_HOLDS
            : (simulatedAnswer?.label ?? "—");
  return `(simulated: ${answer})`;
}
