import type { Db } from "@/lib/db";
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import { medianReturnRates } from "@/lib/pure/simulation/median-return-rates";
import type {
  buildCorrelationMatrix,
  GlidePathEntry,
  WeightedAssetClass,
} from "@/lib/pure/simulation/random";
import { simulationStockShareByAge } from "./simulation-stock-share";

/**
 * A base input on the Simulation's returns: each age's median rate and stock share (VPW).
 * Centred, the household's return table stays: the trials centre on it, and the fixed-return
 * line then runs at the table's rate, as the fixed-return plan does.
 */
export async function simulationEngineInput<
  Base extends PlanYears & { returnRates: { label: string; rate: number }[] },
>(
  db: Db,
  input: Base,
  glidePath: GlidePathEntry[],
  assetClasses: readonly WeightedAssetClass[],
  correlations: Parameters<typeof buildCorrelationMatrix>[1],
  centred: boolean,
) {
  const stockShareByAge = await simulationStockShareByAge(db, input, glidePath);
  if (centred) return { ...input, stockShareByAge };
  const returnRates = medianReturnRates(
    input,
    glidePath,
    assetClasses,
    correlations,
  );
  return { ...input, returnRates, stockShareByAge };
}
