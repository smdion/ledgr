/** The Budget Profiles and budget items. Which profile is active is in budget-profiles.ts. */
import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every Budget Profile, by id. */
export function listBudgetProfiles(db: DbOrTx) {
  return db
    .select()
    .from(schema.budgetProfiles)
    .orderBy(asc(schema.budgetProfiles.id));
}

/** Every Budget Profile's id, in no set order. */
export function listBudgetProfileIds(db: DbOrTx) {
  return db
    .select({ id: schema.budgetProfiles.id })
    .from(schema.budgetProfiles);
}

/** Every profile's budget items, in no set order. */
export function listBudgetItems(db: DbOrTx) {
  return db.select().from(schema.budgetItems);
}

/** One profile's budget items, in no set order: a list a person sees is sorted by its reader. */
export function listProfileBudgetItems(db: DbOrTx, profileId: number) {
  const items = schema.budgetItems;
  return db.select().from(items).where(eq(items.profileId, profileId));
}
