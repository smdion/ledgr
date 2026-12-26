/** The projection health reading: Projection Health's callouts, each under its heading. */
import { z } from "zod/v4";
import type { ProjectionHealthReading } from "@/lib/pure/retirement/plan-health-reading";
import { defineReading } from "@/server/readings/define";
import type { EnvelopeParts } from "@/server/readings/envelope";
import { projectionMissing } from "@/server/readings/envelopes/missing";
import { ledgr } from "@/server/readings/ledgr-text";

function projectionHealthParts(r: ProjectionHealthReading): EnvelopeParts {
  if (r.leads === "none")
    return {
      asOf: null,
      answers: [],
      missing: [projectionMissing(r.verdict.why)],
    };
  return {
    asOf: null,
    answers: [{ basis: "fixedReturns", leads: true, figures: [] }],
    // A callout can quote a person's name, so each is sent as untrusted.
    notes: r.callouts.map((c) => `${c.heading}: ${c.message}`),
    leavesOut: [
      ledgr(
        "The stress test table on the same card: stress_test sends it. No note means the card raises nothing.",
      ),
    ],
  };
}

export const projectionHealth = defineReading({
  key: "projectionHealth",
  procedure: "projection.readings.getProjectionHealth",
  shownOn: { page: "Retirement", card: "Projection Health" },
  figures: {},
  tool: {
    name: "projection_health",
    answers:
      "Call this for Projection Health's notes on the plan: its contribution order, its glide path, its growth, inflation and salary growth assumptions, and a common starting point for the withdrawal strategy. Each note is sent as the card shows it, under its heading.",
    notFor:
      "It doesn't run the plan or judge it: retirement_verdict does. The stress test rows are stress_test's.",
    input: z.strictObject({}),
    // No input: the server reads the active profiles.
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: projectionHealthParts,
});
