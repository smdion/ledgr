/** The chat's Simulation tool: the last Simulation run for today's saved
 *  plan, read from the cache as the dashboard reads it; it never runs one. */
import { z } from "zod/v4";
import { SIMULATION_CONFIDENCE_THRESHOLD } from "@/lib/config/simulation-bar";
import { figure, RATES } from "./figures";
import { planInput } from "./plan-input";
import { defineTool } from "./registry";
import { SIMULATION_MEANINGS as S } from "./retirement-meanings";

export const retirementSimulation = defineTool({
  name: "retirement_simulation",
  description:
    "Call this first for whether the retirement plan is on track: the Retirement page's headline, the last Simulation's success rate (Portfolio Survival) for today's saved settings, Ledgr's verdict on it, and when it ran. It reads the last run and never starts one. Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.getSimulationSummary",
  args: (_input, caller) => planInput(caller),
  shape: (out) => {
    if (!out.result)
      return {
        ready: false as const,
        answer:
          "No Simulation has run for today's saved settings. The Retirement page runs it; until then only the Projection (project_retirement) is available.",
      };
    const rate = out.result.successRate;
    return {
      ready: true as const,
      rates: RATES,
      successRate: figure(rate, S.successRate),
      meetsBar: figure(rate >= SIMULATION_CONFIDENCE_THRESHOLD, S.meetsBar),
      bar: figure(SIMULATION_CONFIDENCE_THRESHOLD, S.bar),
      ranAt: figure(out.computedAt, S.ranAt),
    };
  },
});
