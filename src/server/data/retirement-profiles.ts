import type { DbOrTx } from "@/lib/db";
import { resolveRetirementProfileIdFrom } from "@/lib/pure/household/retirement-profile";
import { listRetirementProfiles } from "@/server/data/active-retirement-profile";
import { listAppSettings } from "@/server/data/settings";

/** The active Retirement Profile's id, for a caller in a transaction or
 *  with no request's shared reads. */
export async function resolveRetirementProfileId(
  db: DbOrTx,
): Promise<number | null> {
  // One after the other: callers pass open transactions, and a
  // PostgreSQL client runs one query at a time.
  const appSettings = await listAppSettings(db);
  const profiles = await listRetirementProfiles(db);
  return resolveRetirementProfileIdFrom(appSettings, profiles);
}
