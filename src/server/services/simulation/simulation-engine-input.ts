import type { Db } from "@/lib/db";
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import { simulationStockShareByAge } from "./simulation-stock-share";

/**
 * A base input as every Simulation runs it: the plan's fixed rates kept (the run's
 * fixed-return line grows at them, and a centred run centres on them), with the mix's stock
 * share by age, which VPW sizes by.
 */
export async function simulationEngineInput<Base extends PlanYears>(
  db: Db,
  input: Base,
  glidePath: GlidePathEntry[],
) {
  const stockShareByAge = await simulationStockShareByAge(db, input, glidePath);
  return { ...input, stockShareByAge };
}
