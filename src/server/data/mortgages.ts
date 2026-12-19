import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every mortgage loan, by id: where no one loan is active, the first stands for the home. */
export function getMortgageLoans(db: DbOrTx) {
  return db
    .select()
    .from(schema.mortgageLoans)
    .orderBy(asc(schema.mortgageLoans.id));
}

/** Every extra mortgage payment, by id. Not by date: a recurring one has none, and the two
 *  databases sort a missing date differently. */
export function getExtraPayments(db: DbOrTx) {
  return db
    .select()
    .from(schema.mortgageExtraPayments)
    .orderBy(asc(schema.mortgageExtraPayments.id));
}
