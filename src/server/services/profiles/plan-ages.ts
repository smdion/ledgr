import { eq } from "drizzle-orm";
import {
  householdTimeline,
  type PlanAges,
} from "@/lib/pure/household/household-timeline";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { calendarYear, parseLocalDateOnly } from "@/lib/utils/date";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { getAllPeople } from "@/server/data/people";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import { settingsFor } from "@/server/services/projection/engine-payload/settings-for";

/**
 * The plan's first day and ages under `profileId`, as the engine payload counts them
 * (householdTimeline), without building one: from the latest snapshot's day, else `asOf`.
 * Null with no person or no settings row for the profile, as the payload.
 */
export async function profilePlanAges(
  db: Db,
  asOf: Date,
  profileId: number,
): Promise<PlanAges | null> {
  const [people, profilePeople, settingsRows, snapshot] = await Promise.all([
    getAllPeople(db),
    db
      .select()
      .from(schema.retirementProfilePeople)
      .where(eq(schema.retirementProfilePeople.profileId, profileId)),
    db
      .select()
      .from(schema.retirementSettings)
      .where(eq(schema.retirementSettings.profileId, profileId)),
    getLatestSnapshotHead(db),
  ]);
  const primary = getPrimaryPerson(people);
  const settings =
    primary && pickProfileSettingsRow(settingsRows, profileId, primary.id);
  if (!primary || !settings) return null;
  const asOfDate = snapshot ? parseLocalDateOnly(snapshot.snapshotDate) : asOf;
  const { currentAge, projectionEndYear } = householdTimeline({
    people: people.map((p) => ({
      personId: p.id,
      birthYear: calendarYear(p.dateOfBirth),
      ...settingsFor(p.id, { profilePeople, settings }),
    })),
    primaryPersonId: primary.id,
    earnerIds: [],
    baseYear: asOfDate.getFullYear(),
  });
  return { asOfDate, currentAge, projectionEndYear };
}
