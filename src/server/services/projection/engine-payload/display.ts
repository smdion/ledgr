/** What the payload returns for the UI only: no engine input reads it. */
import type { Db } from "@/lib/db";
import { resolveLinkedBudgetItemAmounts } from "@/server/services/budget/linked-items";
import { budgetColumnSum, monthWeights } from "@/lib/pure/budget/item-amount";
import { computeWeightedBudgetTotal } from "@/lib/pure/budget/annual-total";
import type { RetirementData } from "./load";

/**
 * Each budget profile's column totals (the budget override's "from
 * profile" choices), with linked items at the amount their contribution
 * account resolves to, not the stale `amounts` column.
 */
export async function budgetSummaries(
  allBudgetProfiles: RetirementData["allBudgetProfiles"],
  allBudgetItems: RetirementData["allBudgetItems"],
  db: Db,
  opts: {
    asOf: Date;
    contributionProfileId?: number;
    salaryProfileId?: number;
  },
) {
  const budgetProfileSummaries = await Promise.all(
    allBudgetProfiles.map(async (p) => {
      const items = allBudgetItems.filter((i) => i.profileId === p.id);
      const labels = p.columnLabels;
      const months = monthWeights(p.columnMonths);
      const numColumns = labels.length;
      const resolvedItems = await resolveLinkedBudgetItemAmounts(
        { db, scope: { asOf: opts.asOf } },
        items,
        numColumns,
        {
          contribProfileId: opts.contributionProfileId ?? null,
          salaryProfileId: opts.salaryProfileId ?? null,
        },
      );
      const totals = labels.map((_: string, colIndex: number) =>
        budgetColumnSum(resolvedItems, colIndex, numColumns),
      );
      const weightedAnnualTotal = months
        ? computeWeightedBudgetTotal(resolvedItems, months, numColumns)
        : null;
      return {
        id: p.id,
        name: p.name,
        isActive: p.isActive,
        columnLabels: labels,
        columnMonths: months,
        columnTotals: totals,
        weightedAnnualTotal,
      };
    }),
  );

  return { budgetProfileSummaries };
}
