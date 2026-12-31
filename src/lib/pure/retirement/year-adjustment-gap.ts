/** Why a relocation year adjustment can't be spent. Imports by path: the migrator bundles this file
 *  (v0128-held-relocation.ts). */
import type { RelocationYearAdjustment } from "./relocation.types";
import type { YearAdjustmentGap } from "../../config/relocation-reasons";
import { yearAdjustmentBudget } from "./year-adjustment-budget";

/** A gone profile first, then a missing column; a typed amount below $0 (the save refuses one; a
 *  stored one can hold it). Null when the adjustment can be spent. */
export function yearAdjustmentGap(
  adjustment: Pick<RelocationYearAdjustment, "budget" | "monthlyExpenses">,
  profiles: readonly { id: number }[],
): YearAdjustmentGap | null {
  const budget = yearAdjustmentBudget(adjustment);
  if (!budget) return adjustment.monthlyExpenses < 0 ? "negative-amount" : null;
  if (!profiles.some((p) => p.id === budget.profileId)) return "profile-gone";
  return budget.column == null ? "no-column" : null;
}
