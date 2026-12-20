/** The budget reading: the active Budget profile at the column the Budget page shows, the
 *  saved active column (else the first). */
import type { Db } from "@/lib/db";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { storedInteger } from "@/lib/utils/stored-integer";
import type { RequestScope } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { computeBudgetActiveSummary } from "@/server/services/budget/active-summary";

export async function budgetReading(ctx: { db: Db; scope: RequestScope }) {
  const settings = await listAppSettings(ctx.db);
  const saved = settings.find((s) => s.key === SK_BUDGET_ACTIVE_COLUMN);
  const selectedColumn = storedInteger(saved?.value, 0);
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
