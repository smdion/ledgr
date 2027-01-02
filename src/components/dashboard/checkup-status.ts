import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones";

export type CheckupLight = "green" | "yellow" | "red" | "gray";

/** A milestone's status as the Checkup's traffic light. */
export function checkupStatus(
  r: Pick<MilestoneResult, "alert" | "status">,
): CheckupLight {
  if (r.alert) return "red";
  if (
    r.status === "reached" ||
    r.status === "covered" ||
    r.status === "onTrack"
  )
    return "green";
  if (r.status === "behind") return "yellow";
  return "gray";
}
