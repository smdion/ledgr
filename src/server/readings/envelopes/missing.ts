/** What a retirement reading can't give yet: the Projection's setup, the Simulation's run. */
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { NO_SPENDING_YEAR } from "@/lib/config/display-labels/coast-fire-sentences";
import type { Missing } from "@/lib/pure/readings/reading-state";
import type { SimulationNotConfigured } from "@/lib/pure/simulation/not-configured";
import { NOT_READY } from "@/server/readings/meanings/retirement-projection";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";

const where = (page: string, card: string, field?: string) => ({
  page: ledgr(page),
  card: ledgr(card),
  ...(field !== undefined && { field: ledgr(field) }),
});

/** The Projection's setup, where a reading's fixed-return answer comes from. */
export function projectionMissing(
  why: "no_return_rate" | null | undefined,
): Missing<LedgrText> {
  return {
    key: "projection",
    label: ledgr("Projection"),
    status: "notSetUp",
    says: ledgr(NOT_READY[why ?? "not_set_up"]),
    enterOn: why
      ? where("Settings", "Reference Data", "Return Rates")
      : where("Settings", "Retirement"),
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
