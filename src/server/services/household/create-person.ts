/** Adds a person to the household: the one way in, for the People page and first-time setup. */
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { zCalendarDate, zMonthKey } from "@/lib/utils/zod-fields";
import { firstRow } from "@/lib/utils/first-row";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import {
  clearOtherPrimaryPeople,
  getAllPeople,
  lockPeopleRows,
} from "@/server/data/people";
import { speculativeJobValues } from "@/server/data/jobs";
import { latchOnboardingFlag } from "@/server/data/first-run";
import { lockFirstRetirementProfile } from "@/server/services/profiles/first-retirement-profile";
import { addPersonToRetirementProfile } from "@/server/services/profiles/duplicate-retirement-profile";

export const personInput = z.object({
  name: z.string().min(1),
  dateOfBirth: zCalendarDate,
  isPrimaryUser: z.boolean().default(false),
  /** Enrolled in Medicare Part D. Left out: a new person is enrolled, an edit keeps what's
   *  stored. */
  medicarePartD: z.boolean().optional(),
  /** The first month of their Medicare; null: the month they turn 65. Left out: a new person has
   *  none entered, an edit keeps what's stored. */
  medicareStart: zMonthKey.nullable().optional(),
});

/**
 * Inside the caller's transaction: the person, their speculative-job peg and their rows in every
 * Retirement profile (cloned from the primary person's). Marked primary, they replace the primary
 * person. Sets onboarding complete unless a stored false must stay (`latchOnboardingFlag`).
 */
export async function createPerson(
  { db: tx, scope }: { db: DbOrTx; scope: { asOf: Date } },
  input: z.output<typeof personInput>,
): Promise<typeof schema.people.$inferSelect> {
  await lockPeopleRows(tx);
  // Resolved BEFORE inserting the new person: existing retirement_profile
  // rows are cloned from these people, never from the new one.
  const existingPeople = await getAllPeople(tx);
  const primaryPerson = getPrimaryPerson(existingPeople);

  const person = await tx
    .insert(schema.people)
    .values(input)
    .returning()
    .then((rows) => firstRow(rows)!);
  if (person.isPrimaryUser) await clearOtherPrimaryPeople(tx, person.id);
  await latchOnboardingFlag(tx);
  // Provision the speculative-job peg with the person, inserted directly (not
  // via jobs.create) to skip the extra-paycheck rebuild.
  await tx
    .insert(schema.jobs)
    .values(speculativeJobValues(person.id, scope.asOf));

  // Completeness invariant: every profile holds rows for every person. Under the
  // first-profile lock, so a concurrent first profile includes this person or is seen.
  await lockFirstRetirementProfile(tx);
  const existingProfiles = await tx
    .select({ id: schema.retirementProfiles.id })
    .from(schema.retirementProfiles);
  for (const profile of existingProfiles)
    await addPersonToRetirementProfile(
      tx,
      { profileId: profile.id, sourceProfileId: profile.id },
      person.id,
      primaryPerson?.id,
    );

  return person;
}
