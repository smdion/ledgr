/** The budget reading: the active Budget profile at the column the Budget page shows, the
 *  saved active column (else the first). */
import type { Db } from "@/lib/db";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { getActiveBudgetColumn } from "@/server/data/column-settings";
import type { RequestScope } from "@/server/data/request-scope";
import { computeBudgetActiveSummary } from "@/server/services/budget/active-summary";

export async function budgetReading(ctx: { db: Db; scope: RequestScope }) {
  const selectedColumn = await getActiveBudgetColumn(ctx.db);
  const summary = await computeBudgetActiveSummary(ctx, { selectedColumn });
  const { profile } = summary;
  return profile === null
    ? { ...summary, profile, activeColumn: null }
    : {
        ...summary,
        profile,
        activeColumn: clampBudgetColumn(profile, selectedColumn),
      };
}
