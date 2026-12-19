/** Every savings fund, as each reader of the emergency fund reads them. */
import { asc } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { withOneEmergencyFund } from "@/lib/pure/savings/emergency-fund-mark";

/** By priority then id, with the emergency fund mark on at most one. */
export async function loadSavingsFunds(db: DbOrTx) {
  const funds = await db
    .select()
    .from(schema.savingsGoals)
    .orderBy(asc(schema.savingsGoals.priority), asc(schema.savingsGoals.id));
  return withOneEmergencyFund(funds);
}
