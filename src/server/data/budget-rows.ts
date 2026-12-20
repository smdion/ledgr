/** Whole-table budget reads. One profile's pick is in budget-profiles.ts. */
import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every Budget Profile, by id. */
export function listBudgetProfiles(db: DbOrTx) {
  return db
    .select()
    .from(schema.budgetProfiles)
    .orderBy(asc(schema.budgetProfiles.id));
}

/** Every profile's budget items, in no set order. */
export function listBudgetItems(db: DbOrTx) {
  return db.select().from(schema.budgetItems);
}
