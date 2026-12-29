/** What each figure of the chat's Simulation answers means, in the
 *  Retirement page's words. */
import { SIMULATION_RUN_LABELS } from "@/lib/config/display-labels/simulation-runs";
import type { Meaning } from "@/server/tools/figures";

export const SIMULATION_MEANINGS = {
  successRate: {
    label: "Investment Survival",
    means:
      "The share of the Simulation's trials (random returns) in which retirement money lasts while it's needed and every year's spending is met. The Retirement page's headline, from the last run for today's saved settings at the default Simulation settings, as the dashboard's Retirement card reads it.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  meetsBar: {
    label: "Clears Ledgr's bar",
    means:
      "Yes when Investment Survival is at or above Ledgr's bar. It is the Simulation's half of the verdict only; the page's colours are notes, not verdicts.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  failureYear: {
    label: "Failing trials fail around",
    means:
      "The median year the Simulation's failing trials first can't fund spending; absent when fewer than a twentieth of the trials fail.",
    calculation: "SIM-09",
  },
  failureReason: {
    label: "Why trials fail",
    means: "The most common reason among the failing trials.",
    calculation: "SIM-09",
  },
  lastRun: {
    label: SIMULATION_RUN_LABELS.lastRun,
    means:
      "When the Simulation run behind these figures ran, as the Retirement page and the Dashboard write it. It reads how long ago, or its date once over a day old.",
  },
  bar: {
    label: "Ledgr's bar",
    means: "The success rate a Simulation run must reach to pass.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
} satisfies Record<string, Meaning>;
