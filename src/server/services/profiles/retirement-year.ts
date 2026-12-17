import { planWithdrawalsStartYear } from "@/lib/pure/household/household-timeline";
import { projectionJobs } from "@/lib/pure/household/profiles";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { resolveRetirementProfileId } from "@/server/data/retirement-profiles";
import { settingsFor } from "@/server/services/projection/engine-payload/settings-for";

/** Each person's birth year and planned retirement age in the active profile only, as
 *  the engine reads it (settingsFor); people without one are left out. */
async function plannedRetirements(db: Db) {
  const [profileId, people, personRows, settings] = await Promise.all([
    resolveRetirementProfileId(db),
    db.select().from(schema.people),
    db.select().from(schema.retirementProfilePeople),
    db.select().from(schema.retirementSettings),
  ]);
  const profilePeople = personRows.filter((r) => r.profileId === profileId);
  const primaryId = getPrimaryPerson(people)?.id ?? null;
  const household = pickProfileSettingsRow(settings, profileId, primaryId);
  const baseRow = profilePeople.find((r) => r.personId === household?.personId);
  return people.flatMap((p) => {
    const born = Number(String(p.dateOfBirth).slice(0, 4));
    const age = baseRow
      ? settingsFor(p.id, { profilePeople, household: baseRow }).retirementAge
      : profilePeople.find((r) => r.personId === p.id)?.retirementAge;
    return born > 1900 && age != null
      ? [{ personId: p.id, birthYear: born, retirementAge: age }]
      : [];
  });
}

/**
 * The first year of withdrawals under the active retirement profile, as the
 * engine counts it (planWithdrawalsStartYear). Null when nobody has a planned age.
 */
export async function householdWithdrawalsStart(db: Db, asOf: Date) {
  const [planned, jobs] = await Promise.all([
    plannedRetirements(db),
    db.select().from(schema.jobs),
  ]);
  if (planned.length === 0) return null;
  return planWithdrawalsStartYear(
    planned,
    projectionJobs(jobs, asOf).map((j) => j.personId),
  );
}
