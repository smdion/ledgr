/**
 * The projection health reading: Projection Health's callouts as the projection response
 * carries them, in the card's order, each with its heading. An empty list means the card
 * raises nothing.
 */
import { PLAN_HEALTH_HEADINGS } from "@/lib/config/display-labels/retirement-projection";
import type { ProjectionNotConfigured } from "@/lib/pure/simulation/not-configured";
import type { PlanHealthCallout } from "./plan-health-callouts";

export type ProjectionHealthReading = {
  topic: "projectionHealth";
  when: null;
  sentence: null;
} & (
  | {
      leads: "none";
      verdict: { kind: "notSetUp"; why: ProjectionNotConfigured | null };
    }
  | {
      leads: "baseline";
      verdict: { kind: "run" };
      callouts: (PlanHealthCallout & { heading: string })[];
    }
);

/** With no callouts (null), the Projection isn't set up. */
export function projectionHealthReadingOf(
  callouts: readonly PlanHealthCallout[] | null,
  notConfigured: ProjectionNotConfigured | null,
): ProjectionHealthReading {
  const base = {
    topic: "projectionHealth",
    when: null,
    sentence: null,
  } as const;
  if (!callouts)
    return {
      ...base,
      leads: "none",
      verdict: { kind: "notSetUp", why: notConfigured },
    };
  return {
    ...base,
    leads: "baseline",
    verdict: { kind: "run" },
    callouts: callouts.map((c) => ({
      ...c,
      heading: PLAN_HEALTH_HEADINGS[c.kind],
    })),
  };
}
