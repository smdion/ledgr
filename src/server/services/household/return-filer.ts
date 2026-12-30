/** Who files the household's one-person return (Single, HOH, QSS): read and stored. */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { parseReturnFilingStatus } from "@/lib/config/filing-status";
import { SK_TAX_RETURN_FILER } from "@/lib/constants/settings-keys";
import { getAllPeople, lockPeopleRows } from "@/server/data/people";
import { upsertSetting } from "@/server/data/settings";
import { loadCapHousehold } from "@/server/services/contributions/cap-household";

/** This year's return status (as the caps read it), the active Retirement Profile's (null: Auto or
 *  a value this version doesn't know) and the stored filer when that names someone in the
 *  household; null: the primary person files. */
export async function loadReturnSetup(db: Db, asOf: Date) {
  const people = await getAllPeople(db);
  const household = await loadCapHousehold(db, people, null, asOf);
  const filerId = household.returnFilerId;
  return {
    filingStatus: parseReturnFilingStatus(household.filingStatus),
    profileFilingStatus: parseReturnFilingStatus(
      household.retirementProfileFilingStatus,
    ),
    filerId: people.some((p) => p.id === filerId) ? filerId : null,
  };
}

/** Stores (or with null clears) the filer, after refusing a person who isn't in the household. */
export function storeReturnFiler(db: Db, personId: number | null) {
  return db.transaction(async (tx) => {
    await lockPeopleRows(tx);
    const people = await getAllPeople(tx);
    if (personId !== null && !people.some((p) => p.id === personId))
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No such person in this household",
      });
    if (personId !== null)
      await upsertSetting(tx, SK_TAX_RETURN_FILER, personId);
    else
      await tx
        .delete(schema.appSettings)
        .where(eq(schema.appSettings.key, SK_TAX_RETURN_FILER));
  });
}
