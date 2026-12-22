import { eq } from "drizzle-orm";
import {
  householdTimeline,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import { projectionJobs } from "@/lib/pure/household/profiles";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { calendarYear, parseLocalDateOnly } from "@/lib/utils/date";
import * as schema from "@/lib/db/schema";
import { toNumber } from "@/lib/utils/numbers";
import type { Db } from "@/lib/db";
import { getAllPeople, listJobs } from "@/server/data/people";
import type { Reads } from "@/server/data/request-scope";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import {
  activeProfileRows,
  settingsFor,
} from "@/server/services/projection/engine-payload/settings-for";

/** A profile's plan years and the plan's own inflation rate, as the engine payload reads it. */
export type ProfilePlan = PlanYears & { inflationRate: number };

/**
 * The plan's first day, ages and retirement year under `profileId`, as the engine payload counts
 * them (householdTimeline, its earners from projectionJobs), without building one: from the latest
 * snapshot's day, else `asOf`. Null with no person, settings row or household row, as the payload.
 */
export async function profilePlanAges(
  db: Db,
  asOf: Date,
  profileId: number,
  reads: Reads,
): Promise<ProfilePlan | null> {
  const [people, profilePeople, settingsRows, snapshot, jobs] =
    await Promise.all([
      reads.load(getAllPeople),
      db
        .select()
        .from(schema.retirementProfilePeople)
        .where(eq(schema.retirementProfilePeople.profileId, profileId)),
      db
        .select()
        .from(schema.retirementSettings)
        .where(eq(schema.retirementSettings.profileId, profileId)),
      reads.load(getLatestSnapshotHead),
      listJobs(db),
    ]);
  const primary = getPrimaryPerson(people);
  const settings =
    primary && pickProfileSettingsRow(settingsRows, profileId, primary.id);
  const rows = settings && activeProfileRows(profilePeople, settings.personId);
  if (!primary || !settings || !rows) return null;
  const asOfDate = snapshot ? parseLocalDateOnly(snapshot.snapshotDate) : asOf;
  const { currentAge, projectionEndYear, retirementYear } = householdTimeline({
    people: people.map((p) => ({
      personId: p.id,
      birthYear: calendarYear(p.dateOfBirth),
      ...settingsFor(p.id, rows),
    })),
    primaryPersonId: primary.id,
    earnerIds: projectionJobs(jobs, asOfDate).map((j) => j.personId),
    baseYear: asOfDate.getFullYear(),
  });
  return {
    asOfDate,
    currentAge,
    projectionEndYear,
    retirementYear,
    inflationRate: toNumber(settings.annualInflation),
  };
}
