/** A reading gets a cached Simulation run here. The peek reads the cache and starts no run. */
import { computeCoastFireSimulation } from "@/server/services/projection/coast-fire";
import { computeMonteCarloProjection } from "@/server/services/simulation/monte-carlo-projection";
import type { SimulationPresetKey } from "@/lib/constants";
import type { RunState } from "@/lib/pure/readings/reading-state";

type CoastFireRunInput = Omit<
  Parameters<typeof computeCoastFireSimulation>[1],
  "forceRefresh" | "peekOnly" | "runId"
>;

export type PortfolioRunInput = Omit<
  Parameters<typeof computeMonteCarloProjection>[1],
  "forceRefresh" | "peekOnly" | "runId"
>;

/** The Coast FIRE Simulation's last run for this input, or a null result when none is cached. */
export function peekCoastFireRun(
  ctx: Parameters<typeof computeCoastFireSimulation>[0],
  input: CoastFireRunInput,
) {
  return computeCoastFireSimulation(ctx, { ...input, peekOnly: true });
}

/** The run state of a peek: a cached result with its time ran; none is not run, or not set up. */
export function runStateOf(
  peek: { result: unknown; computedAt: string | null; notConfigured?: unknown },
  preset: SimulationPresetKey,
): RunState {
  if (peek.result && peek.computedAt !== null)
    return { status: "ran", ranAt: peek.computedAt, preset };
  return { status: peek.notConfigured ? "notSetUp" : "notRun" };
}

/** The portfolio Simulation's last run for this input, or a null result when none is cached. */
export function peekPortfolioRun(
  ctx: Parameters<typeof computeMonteCarloProjection>[0],
  input: PortfolioRunInput,
) {
  return computeMonteCarloProjection(ctx, { ...input, peekOnly: true });
}
