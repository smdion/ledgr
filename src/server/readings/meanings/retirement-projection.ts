/** What each figure of the chat's Projection tool means, in the Retirement
 *  page's words. */
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import { SIMULATION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";
import { NO_RETURN_RATE_MESSAGE } from "@/lib/pure/simulation/return-rate-breakpoints";
import type { Meaning } from "@/server/tools/figures";
import { DOLLARS, PLAN_SETTINGS_MEANINGS } from "./plan-settings";

export { spendingRuleText } from "./plan-settings";

export const RUN =
  "The Projection: one path at the plan's fixed return rates, from the active profiles' saved settings. Not the Simulation, whose success rate is the Retirement page's headline (retirement_verdict reads it).";

/** Why a retirement figure isn't ready, in the pages' words, and where it is set up. */
export const NOT_READY = {
  not_set_up:
    "Not set up: add a person and configure retirement settings (Settings → General: People, then Retirement) to see the Projection.",
  no_return_rate: `${NO_RETURN_RATE_MESSAGE} Return rates are in Settings → Reference Data → Return Rates.`,
  ...SIMULATION_NOT_CONFIGURED_MESSAGE,
};

/** A plan the page can't run yet: its code and what sets it up. */
export function notReady(why: keyof typeof NOT_READY | null | undefined) {
  const code = why ?? "not_set_up";
  return { ready: false as const, why: code, answer: NOT_READY[code] };
}

export const PROJECTION_LEFT_OUT = [
  "Whether the plan is on track, whether the Projection holds and the year it fails, and the Simulation's success rate (Portfolio Survival): retirement_verdict reads them.",
  "Portfolio money (savings outside retirement accounts): retirement figures leave it out on purpose.",
  "Any one year's balances, rates and flows: year_detail reads one year, as the Retirement page's chart shows it.",
];

export const RETIREMENT_MEANINGS = {
  ...PLAN_SETTINGS_MEANINGS,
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
  retirementBalanceAtStart: {
    label: "Retirement money when withdrawals start",
    means: `Retirement accounts' balance in the year withdrawals start; Portfolio money left out. ${DOLLARS}`,
    glossary: "Retirement vs Portfolio money",
    calculation: "ENG-22",
  },
  retirementBalanceAtEnd: {
    label: "Retirement money at the plan's end",
    means: `Retirement accounts' balance in the plan's last year; Portfolio money left out. ${DOLLARS}`,
    glossary: "Retirement vs Portfolio money",
    calculation: "ENG-22",
  },
} satisfies Record<string, Meaning>;

export const FAILURE_REASONS: Record<PlanFailureReason, string> = {
  depleted: "Retirement money runs out while spending is still needed.",
  penaltyGap:
    "The money left is locked behind early-withdrawal penalties, so spending falls short.",
  shortfall: "A year's spending can't be fully funded.",
};
