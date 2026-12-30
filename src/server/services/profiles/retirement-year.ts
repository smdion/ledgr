import { planWithdrawalsStartYear } from "@/lib/pure/household/household-timeline";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { readsOf } from "@/server/data/request-scope";
import { loadPlanHousehold } from "@/server/services/profiles/plan-household";
import { settingsFor } from "@/server/services/projection/engine-payload/settings-for";

/** The first year of withdrawals under the active retirement profile, as the engine counts it
 *  (planWithdrawalsStartYear), from who the plan is for and has a planned retirement age in the
 *  profile (settingsFor); null when nobody has one. `reads`: a request's own. */
export async function householdWithdrawalsStart(
  db: Db,
  asOf: Date,
  reads = readsOf(db),
) {
  const [profile, personRows, { people, jobs, settings }] = await Promise.all([
    loadActiveRetirementProfile(reads),
    db.select().from(schema.retirementProfilePeople),
    loadPlanHousehold(reads, asOf),
  ]);
  const id = profile?.id ?? null;
  const profilePeople = personRows.filter((r) => r.profileId === id);
  const baseRow = profilePeople.find((r) => r.personId === settings?.personId);
  const planned = people.flatMap((p) => {
    const born = Number(String(p.dateOfBirth).slice(0, 4));
    const age = baseRow
      ? settingsFor(p.id, { profilePeople, household: baseRow }).retirementAge
      : profilePeople.find((r) => r.personId === p.id)?.retirementAge;
    return born > 1900 && age != null
      ? [{ personId: p.id, birthYear: born, retirementAge: age }]
      : [];
  });
  if (planned.length === 0) return null;
  return planWithdrawalsStartYear(planned, jobs);
}
