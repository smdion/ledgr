/** The budget line a year's tooltip shows: where the year's spending comes from. */
import type { SpendingSourceFacts } from "@/lib/pure/engine/types";
import type { ProjectionState } from "../projection-table-types";
import { carriedSpendingSourceLabel } from "@/lib/config/display-labels/retirement-projection";

/** The year a carried figure was typed for, a figure typed for this year (with its note), the
 *  phase's set yearly amount, else the budget profile and column; none without a profile. */
export function spendingSourceLabel(
  source: SpendingSourceFacts,
  expenseOverride: number | undefined,
  budgetProfileId: number | undefined,
  budgetProfileSummaries: ProjectionState["budgetProfileSummaries"],
  budgetColumn: number | undefined,
  notes: string | null | undefined,
): string | undefined {
  if (source.spendingSource === "carried")
    return carriedSpendingSourceLabel(source.carriedFromYear);
  if (source.spendingSource === "typed")
    return `Changed for this year${notes ? ` (${notes})` : ""}`;
  if (expenseOverride != null) return "Your set yearly amount";
  const profile = budgetProfileSummaries?.find((p) => p.id === budgetProfileId);
  if (!profile) return undefined;
  const column =
    budgetColumn != null ? profile.columnLabels[budgetColumn] : undefined;
  return `${profile.name}${column ? ` (${column})` : ""}`;
}
