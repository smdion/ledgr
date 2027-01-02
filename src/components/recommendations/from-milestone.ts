import type { Recommendation } from "@/lib/pure/advice/recommendations";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";

/** The milestone each recommendation comes from, for its link back; null for Ledgr's own. */
export function fromMilestoneOf(results: readonly MilestoneResult[]) {
  const milestoneOf = new Map(
    results.map((m) => [m.id, { id: m.id, title: m.title }]),
  );
  return (r: Recommendation) =>
    r.source === "ledgr" ? null : (milestoneOf.get(r.id) ?? null);
}
