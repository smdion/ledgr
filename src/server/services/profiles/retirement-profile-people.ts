/** The write of one person's `retirement_profile_people` row: the per-person values
 *  (retirement age, end age, Social Security, Rule of 55, raise rate) the engine reads. */
import { eq, and } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  MAX_PLAN_END_AGE,
  MAX_RETIREMENT_AGE,
  MIN_PLAN_END_AGE,
  MIN_RETIREMENT_AGE,
} from "@/lib/constants";
import { zId, zNonNegativeDecimal } from "@/lib/utils/zod-fields";
import { firstRow } from "@/lib/utils/first-row";
import { definedFields } from "@/lib/utils/defined-fields";
import { personForSave } from "@/server/services/household/person-for-save";

/** The ages every retirement save takes. */
export const zRetirementAge = z
  .number()
  .int()
  .min(MIN_RETIREMENT_AGE)
  .max(MAX_RETIREMENT_AGE);
export const zPlanEndAge = z
  .number()
  .int()
  .min(MIN_PLAN_END_AGE)
  .max(MAX_PLAN_END_AGE);

export const retirementProfilePersonInput = z.object({
  profileId: zId,
  personId: zId,
  retirementAge: zRetirementAge.optional(),
  endAge: zPlanEndAge.optional(),
  // The monthly benefit at full retirement age. null clears it back to "Not entered".
  socialSecurityPia: zNonNegativeDecimal.nullable().optional(),
  ssStartAge: z.number().int().min(62).max(70).optional(),
  ruleOf55Override: z.boolean().nullable().optional(),
});

/** A new per-person row's refusal: its ages are required. */
export const missingAgesError = () =>
  new TRPCError({
    code: "BAD_REQUEST",
    message:
      "Retirement age and end age are required to add a person to a new profile.",
  });

/** After a settings save in a profile: a saver with no per-person row gets one from the sent ages
 *  and amount, refused without the ages. A row that exists is left as it is. */
export async function syncProfilePerson(
  tx: DbOrTx,
  target: { profileId: number | null; personId: number },
  sent: {
    retirementAge?: number;
    endAge?: number;
    socialSecurityPia?: string;
  },
) {
  const { profileId, personId } = target;
  if (profileId == null) return;
  const [own] = await tx
    .select({ id: schema.retirementProfilePeople.id })
    .from(schema.retirementProfilePeople)
    .where(
      and(
        eq(schema.retirementProfilePeople.profileId, profileId),
        eq(schema.retirementProfilePeople.personId, personId),
      ),
    );
  if (own) return;
  await upsertRetirementProfilePerson({
    ctx: { db: tx },
    input: { profileId, personId, ...sent },
  });
}

/** A user's save of one (profile, person) row: refused for a person not
 *  among the people, unless the profile already holds their row. */
export async function saveRetirementProfilePerson(
  save: Parameters<typeof upsertRetirementProfilePerson>[0],
) {
  const { profileId, personId } = save.input;
  const [held] = await save.ctx.db
    .select({ personId: schema.retirementProfilePeople.personId })
    .from(schema.retirementProfilePeople)
    .where(
      and(
        eq(schema.retirementProfilePeople.profileId, profileId),
        eq(schema.retirementProfilePeople.personId, personId),
      ),
    );
  const person = { sent: personId, stored: held?.personId };
  await personForSave(save.ctx.db, person, "this Retirement profile's row");
  return upsertRetirementProfilePerson(save);
}

/** Create or update one (profile, person) row; a field not sent keeps its stored value. */
async function upsertRetirementProfilePerson({
  ctx,
  input,
}: {
  ctx: { db: DbOrTx };
  // Without the raise rate: `upsertPersonRaiseRate` is its one save.
  input: z.output<typeof retirementProfilePersonInput>;
}) {
  const [existing] = await ctx.db
    .select()
    .from(schema.retirementProfilePeople)
    .where(
      and(
        eq(schema.retirementProfilePeople.profileId, input.profileId),
        eq(schema.retirementProfilePeople.personId, input.personId),
      ),
    );
  // retirementAge/endAge are NOT NULL: the completeness invariant guarantees
  // `existing` in real flows, but a cold insert still needs concrete values.
  if (!existing && (input.retirementAge == null || input.endAge == null))
    throw missingAgesError();
  const { profileId, personId, ...patch } = input;
  const values = {
    profileId,
    personId,
    retirementAge: patch.retirementAge ?? existing!.retirementAge,
    endAge: patch.endAge ?? existing!.endAge,
    ...("socialSecurityPia" in patch
      ? { socialSecurityPia: patch.socialSecurityPia }
      : {}),
    ...("ssStartAge" in patch ? { ssStartAge: patch.ssStartAge } : {}),
    ...("ruleOf55Override" in patch
      ? { ruleOf55Override: patch.ruleOf55Override }
      : {}),
  };
  return existing
    ? ctx.db
        .update(schema.retirementProfilePeople)
        .set(values)
        .where(eq(schema.retirementProfilePeople.id, existing.id))
        .returning()
        .then(firstRow)
    : ctx.db
        .insert(schema.retirementProfilePeople)
        .values(values)
        .returning()
        .then(firstRow);
}

export const retirementProfileHouseholdInput = z.object({
  profileId: zId,
  endAge: zPlanEndAge.optional(),
  ssStartAge: z.number().int().min(62).max(70).optional(),
});

/** Write a household-wide field stored per person (end age, SS start age) to every person's
 *  row in the profile. */
export async function upsertRetirementProfileHouseholdFields({
  ctx,
  input,
}: {
  ctx: { db: DbOrTx };
  input: z.output<typeof retirementProfileHouseholdInput>;
}) {
  const { profileId, ...fields } = input;
  const patch = definedFields(fields);
  if (Object.keys(patch).length === 0) return [];
  return ctx.db
    .update(schema.retirementProfilePeople)
    .set(patch)
    .where(eq(schema.retirementProfilePeople.profileId, profileId))
    .returning();
}
