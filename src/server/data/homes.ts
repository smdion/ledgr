/** The household's home: one row, or none for a household that rents. */
import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import type { Home } from "@/lib/pure/net-worth/home-value";
import { firstRow } from "@/lib/utils/first-row";
import { dropMappingsTo } from "./delete-references";

export async function getHome(db: DbOrTx) {
  const home = await db
    .select()
    .from(schema.homes)
    .orderBy(asc(schema.homes.id))
    .limit(1)
    .then(firstRow);
  return home ?? null;
}

/** Saves `home` over the household's home, or as its first. */
export async function saveHome(tx: DbOrTx, home: Home) {
  const existing = await getHome(tx);
  if (existing)
    await tx
      .update(schema.homes)
      .set(home)
      .where(eq(schema.homes.id, existing.id));
  else await tx.insert(schema.homes).values(home);
}

/** Removes the home and the budget-app links that feed its value. */
export async function removeHome(tx: DbOrTx) {
  await dropMappingsTo(tx, "home");
  await tx.delete(schema.homes);
}
