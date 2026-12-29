import { isNull, asc } from "drizzle-orm";
import { addPersonToRetirementProfile } from "@/server/services/profiles/duplicate-retirement-profile";
import * as schema from "@/lib/db/schema";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import { lockForTransaction } from "@/server/data/lock-row";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { DEFAULT_SIMULATION, DEFAULT_WITHDRAWAL_RATE } from "@/lib/constants";
import type { DbOrTx, Db } from "@/lib/db";
import { getAllPeople } from "@/server/data/people";
import { upsertSetting } from "@/server/data/settings";
import { missingAgesError } from "@/server/services/profiles/retirement-profile-people";

/** The name of an install's first Retirement profile. */
export const FIRST_RETIREMENT_PROFILE_NAME = "Current Retirement";

/** Held by whatever may create the first profile, inside its transaction. */
export function lockFirstRetirementProfile(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "first-retirement-profile");
}

type PersonRow = typeof schema.retirementProfilePeople.$inferInsert;

/**
 * Give an install with saved settings but no Retirement profile its first one, "Current Retirement"
 * (active): each settings row's person a row of their `values` (refused without ages), everyone else
 * one cloned from theirs, with the default FI rate, growing at the Balanced mix. No-op once a profile exists or with no settings.
 */
export async function adoptFirstRetirementProfile(
  db: DbOrTx,
  values: ReadonlyMap<number, Partial<PersonRow>> = new Map(),
): Promise<number | null> {
  return (db as Db).transaction(async (tx) => {
    // Two saves at once: the second waits here, then finds the profile.
    await lockFirstRetirementProfile(tx);
    const [anyProfile] = await tx
      .select({ id: schema.retirementProfiles.id })
      .from(schema.retirementProfiles)
      .limit(1);
    if (anyProfile) return null;
    const settings = await tx
      .select()
      .from(schema.retirementSettings)
      .where(isNull(schema.retirementSettings.profileId))
      .orderBy(asc(schema.retirementSettings.personId));
    if (settings.length === 0) return null;
    const people = await getAllPeople(tx);
    const primary = getPrimaryPerson(people);
    const [profile] = await tx
      .insert(schema.retirementProfiles)
      .values({
        name: FIRST_RETIREMENT_PROFILE_NAME,
        fiRate: String(DEFAULT_WITHDRAWAL_RATE),
        growthChoice: DEFAULT_SIMULATION.preset,
      })
      .returning({ id: schema.retirementProfiles.id });
    const profileId = profile!.id;
    await tx
      .update(schema.retirementSettings)
      .set({ profileId })
      .where(isNull(schema.retirementSettings.profileId));
    await tx.insert(schema.retirementProfilePeople).values(
      settings.map(({ personId }) => {
        const { retirementAge, endAge, ...rest } = values.get(personId) ?? {};
        if (retirementAge == null || endAge == null) throw missingAgesError();
        return { ...rest, retirementAge, endAge, profileId, personId };
      }),
    );
    const target = { profileId, sourceProfileId: profileId };
    for (const p of people)
      if (!settings.some((s) => s.personId === p.id))
        await addPersonToRetirementProfile(tx, target, p.id, primary?.id);
    await upsertSetting(tx, SK_ACTIVE_RETIREMENT_PROFILE_ID, profileId);
    return profileId;
  });
}
