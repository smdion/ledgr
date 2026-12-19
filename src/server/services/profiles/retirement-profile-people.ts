/** The write of one person's `retirement_profile_people` row: the per-person values
 *  (retirement age, end age, Social Security, Rule of 55, raise rate) the engine reads. */
import { eq, and } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { zDecimal, zId, zNonNegativeDecimal } from "@/lib/utils/zod-fields";
import { firstRow } from "@/lib/utils/first-row";
import { definedFields } from "@/lib/utils/defined-fields";
import { personForSave } from "@/server/services/household/person-for-save";

export const retirementProfilePersonInput = z.object({
  profileId: zId,
  personId: zId,
  retirementAge: z.number().int().min(18).max(100).optional(),
  endAge: z.number().int().min(30).max(120).optional(),
  socialSecurityMonthly: zNonNegativeDecimal.optional(),
  // PIA (monthly benefit at Full Retirement Age), per person and
  // opt-in; independent of socialSecurityMonthly. null means "not
  // opted in", never a household-wide default.
  socialSecurityPia: zDecimal.nullable().optional(),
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

/** After a settings save in a profile: the sent raise rate goes to the saver's per-person row.
 *  A saver with no row gets one from the sent ages and amount, refused without the ages. */
export async function syncProfilePerson(
  tx: DbOrTx,
  target: { profileId: number | null; personId: number },
  sent: {
    retirementAge?: number;
    endAge?: number;
    socialSecurityMonthly?: string;
    salaryAnnualIncrease?: string | null;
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
  if (own && sent.salaryAnnualIncrease == null) return;
  await upsertRetirementProfilePerson({
    ctx: { db: tx },
    input: {
      profileId,
      personId,
      ...(!own && {
        retirementAge: sent.retirementAge,
        endAge: sent.endAge,
        socialSecurityMonthly: sent.socialSecurityMonthly,
      }),
      ...(sent.salaryAnnualIncrease != null && {
        salaryAnnualIncrease: sent.salaryAnnualIncrease,
      }),
    },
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
  // The raise rate: only a settings save's (syncProfilePerson), never the API's.
  input: z.output<typeof retirementProfilePersonInput> & {
    salaryAnnualIncrease?: string;
  };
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
    ...("socialSecurityMonthly" in patch
      ? { socialSecurityMonthly: patch.socialSecurityMonthly }
      : {}),
    ...("socialSecurityPia" in patch
      ? { socialSecurityPia: patch.socialSecurityPia }
      : {}),
    ...("ssStartAge" in patch ? { ssStartAge: patch.ssStartAge } : {}),
    ...("ruleOf55Override" in patch
      ? { ruleOf55Override: patch.ruleOf55Override }
      : {}),
    ...(patch.salaryAnnualIncrease !== undefined
      ? { salaryAnnualIncrease: patch.salaryAnnualIncrease }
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
  endAge: z.number().int().min(30).max(120).optional(),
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
