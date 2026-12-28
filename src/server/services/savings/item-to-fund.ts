/** Reads what turning a budget item into a fund does in each Budget Profile (planItemToFund). */
import { TRPCError } from "@trpc/server";
import type { DbOrTx } from "@/lib/db";
import {
  BUDGET_API_SERVICE_VALUES,
  type BudgetApiService,
} from "@/lib/config/budget-apps";
import {
  planItemToFund,
  type ProfileFunding,
} from "@/lib/pure/budget/item-to-fund";
import { resolveRetirementBudget } from "@/lib/pure/budget/retirement-budget";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { listBudgetItems, listBudgetProfiles } from "@/server/data/budget-rows";
import { loadBudgetItemLinks } from "@/server/data/category-links";
import { getActiveBudgetColumn } from "@/server/data/column-settings";
import { readsOf } from "@/server/data/request-scope";

/** Each Budget Profile's part when `budgetItemId` becomes a fund that carries the item's links
 *  to `services`. Refused when the item is gone. */
export async function loadItemToFund(
  db: DbOrTx,
  budgetItemId: number,
  services: readonly BudgetApiService[] = BUDGET_API_SERVICE_VALUES,
): Promise<ProfileFunding[]> {
  const rows = await listBudgetItems(db);
  const item = rows.find((i) => i.id === budgetItemId);
  if (!item)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Budget item not found",
    });

  // A profile holds a category and name once, so these are one line in each profile.
  const sameLine = rows.filter(
    (i) => i.category === item.category && i.subcategory === item.subcategory,
  );
  const links = new Map<number, string[]>(sameLine.map((i) => [i.id, []]));
  const carried: string[] = [];
  for (const service of BUDGET_API_SERVICE_VALUES) {
    const linked = await loadBudgetItemLinks(db, [...links.keys()], service);
    for (const [id, { categoryId }] of linked) {
      const link = `${service}:${categoryId}`;
      links.get(id)?.push(link);
      if (id === item.id && services.includes(service)) carried.push(link);
    }
  }
  const profiles = await listBudgetProfiles(db);
  const retirement = await loadActiveRetirementProfile(readsOf(db));
  return planItemToFund(
    item.id,
    carried,
    sameLine.map((row) => ({ ...row, links: links.get(row.id) ?? [] })),
    profiles,
    await getActiveBudgetColumn(db),
    retirement && resolveRetirementBudget(retirement, profiles),
  );
}
