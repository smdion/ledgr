// The Coast FIRE answer as a sentence, apart from the card's labels (coast-fire-run.ts) so the
// pages that word it in a sentence don't bundle the card's help, nor the card these sentences.

import { FIXED_RETURN_PLAN } from "./retirement-projection";

/** Why a plan with no year of withdrawals gives no sustainable withdrawal and no spending. */
export const NO_SPENDING_YEAR =
  "No sustainable withdrawal or spending in retirement: the plan has no year of withdrawals to measure them in.";

/** The card's Coast FIRE answer as one sentence: `when` is "today" or "in <year>". */
export const COAST_FIRE_SENTENCES = {
  today: "today",
  inYear: (year: string) => `in ${year}`,
  baseline: (when: string) =>
    `${FIXED_RETURN_PLAN}: contributions could stop ${when} and retirement would still work, on average returns (the Simulation can be stricter)`,
  baselineRetiredPlanHolds: `${FIXED_RETURN_PLAN}: already retired, and the plan passes on average returns (the Simulation can be stricter)`,
  both: (when: string) =>
    `Contributions could stop ${when} and retirement would still work, on average returns and in the Simulation`,
  stopTodayFails: (when: string) =>
    `Stopping today fails in the Simulation; contributions could stop ${when}`,
  simulatedFails:
    "Your projection works on average returns, but not in the Simulation",
  needsContributions:
    "Your projection needs contributions all the way to retirement",
} as const;
