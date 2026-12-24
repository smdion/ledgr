import type { MonteCarloPercentileBand } from "./monte-carlo.types";
import type { DecumulationDefaults } from "@/lib/pure/engine/types";
import {
  getStrategyMeta,
  type StrategyDefaults,
} from "@/lib/config/withdrawal-strategies";
import { runningStrategyParams } from "@/lib/config/strategy-params";
import type { GuardrailRails } from "@/lib/config/display-labels/withdrawal";

/** The rate range (p25–p75) the runs' guardrails anchored on, from the first retirement year
 *  that has one. Undefined for a strategy with no anchor, or with no run to read. */
export function gkAnchorRangeOf(
  bands: readonly Pick<MonteCarloPercentileBand, "assumptions">[] | undefined,
): { p25: number; p75: number } | undefined {
  return bands?.find((band) => band.assumptions?.gkAnchorRange)?.assumptions
    ?.gkAnchorRange;
}

/** The anchor's rail factors and the moves past them (fractions). */
export type GuardrailsBand = Pick<
  StrategyDefaults<"guyton_klinger">,
  "upperGuardrail" | "lowerGuardrail" | "increasePercent" | "decreasePercent"
>;

/** The band Guardrails runs with, from the params the engine runs (runningStrategyParams).
 *  Null under a strategy that keeps no anchor rate; Guardrails is the one that does. */
export function gkBandOf(
  defaults: Pick<DecumulationDefaults, "withdrawalStrategy" | "strategyParams">,
): GuardrailsBand | null {
  const running = getStrategyMeta(defaults.withdrawalStrategy ?? "fixed");
  if (running.spendingRule.yearOne !== "budget_anchor") return null;
  const { upperGuardrail, lowerGuardrail, increasePercent, decreasePercent } =
    runningStrategyParams("guyton_klinger", defaults.strategyParams);
  return { upperGuardrail, lowerGuardrail, increasePercent, decreasePercent };
}

/** Where the band's rails sit around an anchor rate: below `low` spending is raised, above
 *  `high` it's cut (guyton-klinger.ts). */
export function gkRailsOf(
  anchor: number,
  band: GuardrailsBand,
): GuardrailRails {
  return {
    low: anchor * band.upperGuardrail,
    high: anchor * band.lowerGuardrail,
    raise: band.increasePercent,
    cut: band.decreasePercent,
  };
}
