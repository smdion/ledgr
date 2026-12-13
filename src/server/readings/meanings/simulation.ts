/** What each figure of the chat's Simulation answers means, in the
 *  Retirement page's words. */
import { SIMULATED_SPENDING_LABEL } from "@/lib/config/display-labels/withdrawal";
import type { Meaning } from "@/server/tools/figures";

export const SIMULATION_MEANINGS = {
  successRate: {
    label: "Portfolio Survival",
    means:
      "The share of the Simulation's trials (random returns) in which retirement money lasts while it's needed and every year's spending is met. The Retirement page's headline, from the last run for today's saved settings at the default Simulation settings, as the dashboard's Retirement card reads it.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  meetsBar: {
    label: "Clears Ledgr's bar",
    means:
      "Yes when Portfolio Survival is at or above Ledgr's bar. It is the Simulation's half of the verdict only; the page's colours are notes, not verdicts.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  failureYear: {
    label: "Failing trials fail around",
    means:
      "The median year the Simulation's failing trials first can't fund spending; absent when fewer than 5% of trials fail.",
    calculation: "SIM-09",
  },
  failureReason: {
    label: "Why trials fail",
    means: "The most common reason among the failing trials.",
    calculation: "SIM-09",
  },
  bar: {
    label: "Ledgr's bar",
    means: "The success rate a Simulation run must reach to pass.",
    glossary: "Success rate",
    calculation: "SIM-09",
  },
  sustainableSpending: {
    label: SIMULATED_SPENDING_LABEL,
    means:
      "The median, over the trials of the last run for today's saved settings, of year 1's withdrawal from retirement accounts before tax (spending less Social Security, plus the tax on the withdrawal, as a whole year's amount), each in its trial's today's dollars. It is not a tested amount: it says nothing about whether that spending lasts, and failing trials count too. With a fixed budget it stays close to year 1's figure.",
    calculation: "ENG-26",
  },
  ranAt: {
    label: "Simulation run at",
    means:
      "When this run was made (UTC). It is read only while today's saved settings still match it.",
  },
} satisfies Record<string, Meaning>;
