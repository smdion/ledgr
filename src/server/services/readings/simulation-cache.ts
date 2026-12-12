/** A reading gets a cached Simulation run here. The peek reads the cache and starts no run. */
import { computeCoastFireSimulation } from "@/server/services/projection/coast-fire";

type CoastFireRunInput = Omit<
  Parameters<typeof computeCoastFireSimulation>[1],
  "forceRefresh" | "peekOnly" | "runId"
>;

/** The Coast FIRE Simulation's last run for this input, or a null result when none is cached. */
export function peekCoastFireRun(
  ctx: Parameters<typeof computeCoastFireSimulation>[0],
  input: CoastFireRunInput,
) {
  return computeCoastFireSimulation(ctx, { ...input, peekOnly: true });
}
