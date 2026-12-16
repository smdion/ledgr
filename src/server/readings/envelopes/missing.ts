/** What a retirement reading can't give yet: the Projection's setup, the Simulation's run. */
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { NO_SPENDING_YEAR } from "@/lib/config/display-labels/coast-fire-sentences";
import type { Missing } from "@/lib/pure/readings/reading-state";
import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  SIMULATION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
  type SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";

/** Why a retirement figure isn't ready, in the pages' words, and where it is set up. */
const NOT_READY = {
  not_set_up:
    "Not set up: add a person and configure retirement settings (Settings → General: People, then Retirement) to see the Projection.",
  no_return_rate: `${PROJECTION_NOT_CONFIGURED_MESSAGE.no_return_rate} Growth rates are in Settings → Reference Data → Growth and glide paths.`,
  mix_not_set_up: `${PROJECTION_NOT_CONFIGURED_MESSAGE.mix_not_set_up} The Simulation's notice names why; the profile's glide path and its growth choice are set on the Retirement page's Growth and glide path card.`,
  ...SIMULATION_NOT_CONFIGURED_MESSAGE,
};

/** Where each reason the Projection can't run is set up. */
const SET_UP_ON = {
  not_set_up: where("Settings", "Retirement"),
  no_return_rate: where("Settings", "Reference Data", "Growth and glide paths"),
  mix_not_set_up: where("Retirement", "Growth and glide path"),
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
    enterOn: SET_UP_ON[why ?? "not_set_up"],
  };
}

/** A plan with no year of withdrawals has no sustainable withdrawal to compare with spending. */
export function noSpendingYearMissing(): Missing<LedgrText> {
  return {
    key: "sustainableWithdrawal",
    label: ledgr("Sustainable withdrawal and spending"),
    status: "unavailable",
    says: ledgr(NO_SPENDING_YEAR),
    enterOn: where("Settings", "Retirement"),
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
    enterOn: where("Settings", "Reference Data"),
  };
}
