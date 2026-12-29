import { planWithdrawalsStartYear } from "@/lib/pure/household/household-timeline";
import { planPeople } from "@/lib/pure/household/plan-people";
import { plannedJobs } from "@/lib/pure/household/profiles";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { getAllPeople, listJobs } from "@/server/data/people";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { settingsFor } from "@/server/services/projection/engine-payload/settings-for";

/** Who the plan is for (`planPeople`, in the plan's first year) and has a planned retirement age
 *  in the active profile (settingsFor), with their birth year. */
async function plannedRetirements(
  db: Db,
  reads: Reads,
  jobs: readonly { personId: number }[],
  asOf: Date,
) {
  const [profile, people, personRows, settings, snapshot, appSettings] =
    await Promise.all([
      loadActiveRetirementProfile(reads),
      reads.load(getAllPeople),
      db.select().from(schema.retirementProfilePeople),
      db.select().from(schema.retirementSettings),
      reads.load(getLatestSnapshotHead),
      reads.load(listAppSettings),
    ]);
  const start = snapshot ? parseLocalDateOnly(snapshot.snapshotDate) : asOf;
  const id = profile?.id ?? null;
  const profilePeople = personRows.filter((r) => r.profileId === id);
  const primary = getPrimaryPerson(people);
  const household = pickProfileSettingsRow(settings, id, primary?.id ?? null);
  const baseRow = profilePeople.find((r) => r.personId === household?.personId);
  const { status } = thisYearFilingStatus(appSettings, household?.filingStatus);
  const inPlan = planPeople(people, {
    status,
    jobs,
    year: start.getFullYear(),
  });
  return inPlan.flatMap((p) => {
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
  const jobs = plannedJobs(await listJobs(db), asOf);
  const planned = await plannedRetirements(db, reads, jobs, asOf);
  if (planned.length === 0) return null;
  return planWithdrawalsStartYear(planned, jobs);
}
