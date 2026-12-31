/** The Budget Profile and column a relocation year adjustment spends. Imports by path: the migrator
 *  bundles this file (through year-adjustment-gap.ts). */
import type {
  RelocationYearAdjustment,
  YearAdjustmentBudget,
} from "./relocation.types";

/** The profile and column an adjustment names, or null for a typed amount. */
export function yearAdjustmentBudget(
  adjustment: Pick<RelocationYearAdjustment, "budget">,
): YearAdjustmentBudget | null {
  return adjustment.budget ?? null;
}
