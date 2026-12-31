/** Which profile of each kind is active: the row marked `is_active`, at most one per kind (the
 *  database refuses a second). Reads one id, and makes one active. */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import type { PlanProfileKind } from "@/lib/config/plans";
import { pickActiveProfile } from "@/lib/pure/household/active-profile";
import { lockPickedProfile } from "./lock-row";

export const PROFILE_TABLE = {
  budget: schema.budgetProfiles,
  contribution: schema.contributionProfiles,
  salary: schema.salaryProfiles,
  retirement: schema.retirementProfiles,
} as const;

/** The active profile's id; null when none of that kind is active. */
export async function activeProfileId(
  db: DbOrTx,
  kind: PlanProfileKind,
): Promise<number | null> {
  const table = PROFILE_TABLE[kind];
  const rows = await db
    .select({ id: table.id, isActive: table.isActive })
    .from(table)
    .where(eq(table.isActive, true));
  return pickActiveProfile(rows)?.id ?? null;
}

/** Make a profile its kind's only active one, inside the caller's transaction; `null` leaves none
 *  active. NOT_FOUND when the profile is gone, with the one active before kept. */
export async function makeActive(
  tx: DbOrTx,
  kind: PlanProfileKind,
  id: number | null,
): Promise<void> {
  const table = PROFILE_TABLE[kind];
  if (id !== null) await lockPickedProfile(tx, table, id);
  await tx
    .update(table)
    .set({ isActive: false })
    .where(eq(table.isActive, true));
  if (id !== null)
    await tx.update(table).set({ isActive: true }).where(eq(table.id, id));
}
