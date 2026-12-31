/** The Changes by year rows that set a salary, each on its Retirement Profile and able to switch
 *  to a Contribution and a Salary Profile: their saves, and the refusal to delete a profile one
 *  of them uses. */
import { asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import { profileInYearsMessage } from "@/lib/config/display-labels/profile-delete";
import { lockPickedProfile } from "@/server/data/lock-row";
import { writtenRow } from "@/server/data/written-row";
import { personForSave } from "@/server/services/household/person-for-save";
import { personForUpdate } from "@/server/services/household/person-for-update";

const TABLE = schema.retirementSalaryOverrides;
const SAVED = "this salary change";

type SalaryChange = Pick<
  typeof TABLE.$inferInsert,
  | "personId"
  | "projectionYear"
  | "overrideSalary"
  | "contributionProfileId"
  | "salaryProfileId"
  | "notes"
>;

/** Refuses a save that picks a profile that is gone. */
async function lockPicks(tx: DbOrTx, change: SalaryChange) {
  if (change.salaryProfileId != null)
    await lockPickedProfile(tx, schema.salaryProfiles, change.salaryProfileId);
  if (change.contributionProfileId != null)
    await lockPickedProfile(
      tx,
      schema.contributionProfiles,
      change.contributionProfileId,
    );
}

export function createSalaryChange(
  db: Db,
  change: SalaryChange & { profileId: number },
  createdBy: string,
) {
  return db.transaction(async (tx) => {
    await lockPicks(tx, change);
    await personForSave(tx, { sent: change.personId }, SAVED);
    return tx
      .insert(TABLE)
      .values({ ...change, createdBy })
      .returning()
      .then(writtenRow("Salary change"));
  });
}

export function updateSalaryChange(
  db: Db,
  id: number,
  change: SalaryChange,
  updatedBy: string,
) {
  return db.transaction(async (tx) => {
    await lockPicks(tx, change);
    await personForUpdate(tx, TABLE, id, change.personId, SAVED);
    return tx
      .update(TABLE)
      .set({ ...change, updatedBy })
      .where(eq(TABLE.id, id))
      .returning()
      .then(writtenRow("Salary change"));
  });
}

const PROFILE_COLUMN = {
  contribution: TABLE.contributionProfileId,
  salary: TABLE.salaryProfileId,
};

/** Refuses to delete a profile a year uses: the columns are `ON DELETE set null`, so the
 *  delete would silently empty them. */
export async function assertNoYearUses(
  db: DbOrTx,
  kind: keyof typeof PROFILE_COLUMN,
  profileId: number,
): Promise<void> {
  const rows = await db
    .select({
      retirementProfile: schema.retirementProfiles.name,
      year: TABLE.projectionYear,
      person: schema.people.name,
    })
    .from(TABLE)
    .innerJoin(
      schema.retirementProfiles,
      eq(schema.retirementProfiles.id, TABLE.profileId),
    )
    .leftJoin(schema.people, eq(schema.people.id, TABLE.personId))
    .where(eq(PROFILE_COLUMN[kind], profileId))
    .orderBy(asc(TABLE.profileId), asc(TABLE.projectionYear), asc(TABLE.id));
  if (rows.length === 0) return;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: profileInYearsMessage(rows),
  });
}
