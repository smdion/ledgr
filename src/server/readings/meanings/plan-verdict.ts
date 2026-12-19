/** What the Projection's verdict figures of the plan verdict reading mean, in the Retirement
 *  page's words. */
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import type { Meaning } from "@/server/tools/figures";

export const PLAN_VERDICT_MEANINGS = {
  holds: {
    label: "Projection holds",
    means:
      "Yes when retirement money lasts to the plan's end and every year's spending is met, at fixed returns. A plan that holds here can still fail in many Simulation trials.",
    glossary: "Fixed returns vs Simulation",
    calculation: "SIM-10",
  },
  failureYear: {
    label: "Fails in",
    means: "The first year the Projection can't fund spending.",
    calculation: "SIM-10",
  },
  failureReason: {
    label: "Why it fails",
    means: "Why that year's spending can't be funded.",
    calculation: "SIM-10",
  },
} satisfies Record<string, Meaning>;

export const FAILURE_REASONS: Record<PlanFailureReason, string> = {
  depleted: "Retirement money runs out while spending is still needed.",
  penaltyGap:
    "The money left is locked behind early-withdrawal penalties, so spending falls short.",
  shortfall: "A year's spending can't be fully funded.",
};
