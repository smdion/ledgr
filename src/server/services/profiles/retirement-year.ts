import { planWithdrawalsStartYear } from "@/lib/pure/household/household-timeline";
import { projectionJobs } from "@/lib/pure/household/profiles";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { getAllPeople } from "@/server/data/people";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { settingsFor } from "@/server/services/projection/engine-payload/settings-for";

/** Who has a planned retirement age in the active profile (settingsFor), with their birth year. */
async function plannedRetirements(db: Db, reads: Reads) {
  const [profile, people, personRows, settings] = await Promise.all([
    loadActiveRetirementProfile(reads),
    reads.load(getAllPeople),
    db.select().from(schema.retirementProfilePeople),
    db.select().from(schema.retirementSettings),
  ]);
  const id = profile?.id ?? null;
  const profilePeople = personRows.filter((r) => r.profileId === id);
  const primary = getPrimaryPerson(people);
  const household = pickProfileSettingsRow(settings, id, primary?.id ?? null);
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

/** The first year of withdrawals under the active retirement profile, as the engine counts it
 *  (planWithdrawalsStartYear); null when nobody has a planned age. `reads`: a request's own. */
export async function householdWithdrawalsStart(
  db: Db,
  asOf: Date,
  reads = readsOf(db),
) {
  const planned = await plannedRetirements(db, reads);
  if (planned.length === 0) return null;
  const jobs = await db.select().from(schema.jobs);
  const earnerIds = projectionJobs(jobs, asOf).map((j) => j.personId);
  return planWithdrawalsStartYear(planned, earnerIds);
}
