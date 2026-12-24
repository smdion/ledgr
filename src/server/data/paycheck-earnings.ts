import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every job's other-pay lines, in no set order. */
export function listPaycheckEarnings(db: DbOrTx) {
  return db.select().from(schema.paycheckEarnings);
}
