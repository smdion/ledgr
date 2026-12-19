/** The cached category list as the spending readers read it: the Expenses
 *  comparison and the merchant search. */
import { z } from "zod/v4";
import { log } from "@/lib/logger";
import { cacheGet } from "@/lib/budget-api";
import type { SpendCategoryGroup } from "@/lib/pure/budget/category-spend";

/** A list cached before groups carried `isIncome` has none: not income until
 *  the next sync, which also brings Actual's names. */
const cachedCategoryGroups = z.array(
  z.looseObject({
    name: z.string().optional(),
    isIncome: z.boolean().optional(),
    categories: z.array(
      z.looseObject({ id: z.string(), name: z.string().optional() }),
    ),
  }),
);

/** The cached category groups; none when unread or unreadable. */
export async function cachedSpendGroups(
  db: Parameters<typeof cacheGet>[0],
  service: Parameters<typeof cacheGet>[1],
): Promise<SpendCategoryGroup[]> {
  const cached = await cacheGet(db, service, "categories");
  if (!cached) return [];
  const groups = cachedCategoryGroups.safeParse(cached.data);
  if (!groups.success) {
    log("warn", "spend_groups.categories_cache_unreadable", {
      service,
      error: groups.error.message.slice(0, 200),
    });
    return [];
  }
  return groups.data;
}
