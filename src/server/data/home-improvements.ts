import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every home improvement, by year and then id. */
export function getHomeImprovements(db: DbOrTx) {
  return db
    .select()
    .from(schema.homeImprovementItems)
    .orderBy(
      asc(schema.homeImprovementItems.year),
      asc(schema.homeImprovementItems.id),
    );
}
