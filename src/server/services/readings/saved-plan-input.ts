/** A reading's input when the caller sends none: the saved plan, read on the server. */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";

/** The saved plan input: the active profiles and the saved snapshot pick. */
export async function savedPlanInput(db: DbOrTx) {
  const [pick] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, SK_RETIREMENT_SNAPSHOT_ID))
    .limit(1);
  return savedPlanInputOf(pick?.value);
}
