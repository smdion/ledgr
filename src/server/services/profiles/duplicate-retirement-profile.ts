// Copies a Retirement Profile's rows: one person's into a profile
// (addPersonToRetirementProfile), or its settings, every person's row, its budget
// changes and its Custom glide path into a new profile (duplicateProfile's retirement kind).
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { getAllPeople } from "@/server/data/people";
import { loadProfilePeople } from "@/server/data/retirement-settings";

export type RetirementProfile = typeof schema.retirementProfiles.$inferSelect;
export type DuplicateInput = { sourceProfileId: number; name: string };

/** Completeness invariant: give a person with no row in `profileId` one copied from
 *  `sourceProfileId`'s: their own, else the primary person's (else the lowest id's) with the raise
 *  rate and Social Security unset. A source with no rows gives none. */
export async function addPersonToRetirementProfile(
  tx: DbOrTx,
  target: { profileId: number; sourceProfileId: number },
  personId: number,
  primaryPersonId: number | undefined,
): Promise<void> {
  const { profileId, sourceProfileId } = target;
  const rows = await loadProfilePeople(tx, { profileId: sourceProfileId });
  const sourcePersonRow =
    rows.find((r) => r.personId === personId) ??
    rows.find((r) => r.personId === primaryPersonId) ??
    rows[0];
  if (sourcePersonRow) {
    const {
      id: _ppId,
      personId: sourcePersonId,
      profileId: _ppProfileId,
      ...perPersonFields
    } = sourcePersonRow;
    // A raise rate and a Social Security benefit are each person's own: a row
    // copied from someone else's has none ("Not entered").
    const notOwn = sourcePersonId !== personId && {
      salaryAnnualIncrease: null,
      socialSecurityPia: null,
    };
    await tx.insert(schema.retirementProfilePeople).values({
      ...perPersonFields,
      ...notOwn,
      personId,
      profileId,
    });
  }
}

export function sourceNotFound(): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "Source profile not found",
  });
}

/** Each person's rows into the new profile through addPersonToRetirementProfile. */
export function duplicateRetirementProfile(
  db: Db,
  input: DuplicateInput & { description?: string },
): Promise<RetirementProfile> {
  return db.transaction(async (tx) => {
    const people = await getAllPeople(tx);
    if (people.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "No people exist to seed the new profile with.",
      });
    }
    const [sourceSettings] = await tx
      .select()
      .from(schema.retirementSettings)
      .where(eq(schema.retirementSettings.profileId, input.sourceProfileId));
    if (!sourceSettings) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Source profile has no settings to duplicate.",
      });
    }

    const [source] = await tx
      .select()
      .from(schema.retirementProfiles)
      .where(eq(schema.retirementProfiles.id, input.sourceProfileId));
    if (!source) throw sourceNotFound();
    // Every column of the source but its identity and name; a given description replaces its own.
    const { id: _id, name: _name, createdAt: _createdAt, ...copied } = source;
    const [newProfile] = await tx
      .insert(schema.retirementProfiles)
      .values({
        ...copied,
        isActive: false,
        name: input.name,
        description: input.description ?? source.description,
      })
      .returning();
    if (!newProfile) throw new Error("Failed to create profile.");

    const { id: _rowId, personId: _unread, ...settings } = sourceSettings;
    await tx
      .insert(schema.retirementSettings)
      .values({ ...settings, profileId: newProfile.id });
    const target = {
      profileId: newProfile.id,
      sourceProfileId: input.sourceProfileId,
    };
    const primaryPersonId = getPrimaryPerson(people)?.id;
    for (const p of people)
      await addPersonToRetirementProfile(tx, target, p.id, primaryPersonId);
    /** The source's rows of a table, as the copy's own. */
    const asCopy = <R extends { id: number }>(rows: readonly R[]) =>
      rows.map(({ id: _, ...row }) => ({ ...row, profileId: newProfile.id }));
    // Its changes by year.
    const b = schema.retirementBudgetChanges;
    const budgets = asCopy(
      await tx.select().from(b).where(eq(b.profileId, source.id)),
    );
    if (budgets.length > 0) await tx.insert(b).values(budgets);
    const s = schema.retirementSalaryOverrides;
    const salaries = asCopy(
      await tx.select().from(s).where(eq(s.profileId, source.id)),
    );
    if (salaries.length > 0) await tx.insert(s).values(salaries);
    const o = schema.projectionOverrides;
    const sets = asCopy(
      await tx.select().from(o).where(eq(o.profileId, source.id)),
    );
    if (sets.length > 0) await tx.insert(o).values(sets);
    // The copy keeps the source's growth choice, or its open question (the column), and its own
    // copy of the Custom rows.
    const g = schema.retirementProfileGlidePaths;
    const custom = asCopy(
      await tx.select().from(g).where(eq(g.profileId, source.id)),
    );
    if (custom.length > 0) await tx.insert(g).values(custom);
    return newProfile;
  });
}
