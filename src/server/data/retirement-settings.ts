/** The active retirement profile's household settings row. */

import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { readStoredInflation } from "@/lib/db/stored-inflation-rate";
import {
  pickProfileSettingsRow,
  resolveRetirementProfileIdFrom,
} from "@/lib/pure/household/retirement-profile";
import { listRetirementProfiles } from "@/server/data/active-retirement-profile";
import type { Reads } from "@/server/data/request-scope";

/** Every person's settings row in every Retirement Profile, in no set order. */
export function listRetirementSettings(db: DbOrTx) {
  return db.select().from(schema.retirementSettings);
}

/**
 * The settings row of the active retirement profile (unset or stale = the
 * lowest id), the primary person's within it (pickProfileSettingsRow), its
 * inflation rate held (readStoredInflation).
 */
export async function loadActiveRetirementSettings(
  reads: Pick<Reads, "load">,
  appSettings: { key: string; value: unknown }[],
  primaryPersonId: number | null,
) {
  const [retSettings, retProfiles] = await Promise.all([
    reads.load(listRetirementSettings),
    reads.load(listRetirementProfiles),
  ]);
  return readStoredInflation(
    pickProfileSettingsRow(
      retSettings,
      resolveRetirementProfileIdFrom(appSettings, retProfiles),
      primaryPersonId,
    ),
  );
}

/** The per-person rows of a settings row's profile, by person id; a row with
 *  no profile has none. */
export async function loadProfilePeople(
  db: DbOrTx,
  { profileId }: { profileId: number | null },
) {
  return profileId == null
    ? []
    : db
        .select()
        .from(schema.retirementProfilePeople)
        .where(eq(schema.retirementProfilePeople.profileId, profileId))
        .orderBy(asc(schema.retirementProfilePeople.personId));
}
