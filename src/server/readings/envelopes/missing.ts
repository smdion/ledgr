/** What a reading can't give yet: a portfolio snapshot, the Projection's setup, the
 *  Simulation's run. */
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { NO_SPENDING_YEAR } from "@/lib/config/display-labels/coast-fire-sentences";
import { FIRST_YEAR_WITHDRAWAL_LABEL } from "@/lib/config/display-labels/withdrawal";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import type { Missing } from "@/lib/pure/readings/reading-state";
import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
  type SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";

/** Why a retirement figure isn't ready, in the pages' words, and where it is set up. */
const NOT_READY = {
  not_set_up: `Not set up: an admin can add a person (Settings → General: People) and retirement settings (${RETIREMENT_PROFILE_PLACE}) to see the Projection.`,
  ...PROJECTION_NOT_CONFIGURED_MESSAGE,
  no_growth_choice: `${PROJECTION_NOT_CONFIGURED_MESSAGE.no_growth_choice} The choice is on ${RETIREMENT_PROFILE_PLACE}.`,
  no_typed_rates: `${PROJECTION_NOT_CONFIGURED_MESSAGE.no_typed_rates} The rates are on ${RETIREMENT_PROFILE_PLACE}.`,
  no_retirement_budget: `${PROJECTION_NOT_CONFIGURED_MESSAGE.no_retirement_budget} Type an amount on ${RETIREMENT_PROFILE_PLACE}, or fill in a budget on Budget.`,
  no_filing_status: `${PROJECTION_NOT_CONFIGURED_MESSAGE.no_filing_status} An admin can choose one on the Taxes page.`,
};

/** The card that holds a Retirement Profile's settings, once there are any. */
export const RETIREMENT_PROFILE_CARD = where(
  "Profiles",
  "Projection Assumptions",
);

/** Where a reason the Projection or the Simulation can't run is set up: the first settings are made
 *  on the Retirement tab, before it has a card, and what a mix is made of in Settings. */
const setUpOn = (why: ProjectionNotConfigured | "not_set_up") => {
  if (why === "not_set_up") return where("Profiles", "Retirement");
  if (why === "no_filing_status")
    return where("Taxes this year", "Filing Status");
  if (
    why === "no_growth_choice" ||
    why === "no_typed_rates" ||
    why === "no_retirement_budget"
  )
    return RETIREMENT_PROFILE_CARD;
  return where("Settings", "Reference Data");
};

/** The Projection's setup, where a reading's fixed-return answer comes from. */
export function projectionMissing(
  why: ProjectionNotConfigured | null | undefined,
): Missing<LedgrText> {
  return {
    key: "projection",
    label: ledgr("Projection"),
    status: "notSetUp",
    says: ledgr(NOT_READY[why ?? "not_set_up"]),
    enterOn: setUpOn(why ?? "not_set_up"),
  };
}

/** No portfolio snapshot saved: the reading's sentence says what that leaves out. */
export function snapshotMissing(says: string): Missing<LedgrText> {
  return {
    key: "snapshot",
    label: ledgr("Portfolio snapshot"),
    status: "notEntered",
    says: ledgr(says),
    enterOn: where("Portfolio", "Account Balances"),
  };
}

/** A plan with no year of withdrawals has no first-year withdrawal to compare with spending. */
export function noSpendingYearMissing(): Missing<LedgrText> {
  return {
    key: "sustainableWithdrawal",
    label: ledgr(`${FIRST_YEAR_WITHDRAWAL_LABEL} and spending`),
    status: "unavailable",
    says: ledgr(NO_SPENDING_YEAR),
    enterOn: RETIREMENT_PROFILE_CARD,
  };
}

type AbsentRun =
  | { absent: "notRun" }
  | { absent: "notConfigured"; why: SimulationNotConfigured };

/** A reading's absent Simulation run: not run (the Run button on `card`), or not set up. */
export function simulationMissing(
  absent: AbsentRun,
  card: string,
): Missing<LedgrText> {
  const base = { key: "simulation", label: ledgr("Simulation") };
  if (absent.absent === "notRun")
    return {
      ...base,
      status: "notRun",
      says: ledgr(SIMULATION_NOT_RUN),
      enterOn: where("Retirement", card, "Run"),
    };
  return {
    ...base,
    status: "notSetUp",
    says: ledgr(NOT_READY[absent.why]),
    enterOn: setUpOn(absent.why),
  };
}
