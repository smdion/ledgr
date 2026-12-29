import { and, asc, eq, ne } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { lockForTransaction } from "@/server/data/lock-row";
import type { Reads } from "@/server/data/request-scope";

/** Every person, ordered by id. Returns the thenable query builder, for `Promise.all`. */
export function getAllPeople(db: DbOrTx) {
  return db.select().from(schema.people).orderBy(asc(schema.people.id));
}

/** Every person's id and name, in no set order: for a lookup by id. */
export function listPersonNames(db: DbOrTx) {
  return db
    .select({ id: schema.people.id, name: schema.people.name })
    .from(schema.people);
}

/** Every person's jobs, ended and speculative ones too, in no set order: a reader picks and sorts
 *  its own (filterActiveJobs, findActiveJob, plannedJobs). */
export function listJobs(db: DbOrTx) {
  return db.select().from(schema.jobs);
}

/** The primary person (getPrimaryPerson) only when someone is marked primary, else null; through
 *  the request's shared read of the people. */
export async function loadMarkedPrimaryPerson(reads: Reads) {
  const primary = getPrimaryPerson(await reads.load(getAllPeople));
  return primary?.isPrimaryUser ? primary : null;
}

/** Taken first by a save that writes more than one person's row (marking a person primary), so such saves run one at a time and never lock rows crosswise. */
export function lockPeopleRows(tx: DbOrTx): Promise<void> {
  return lockForTransaction(tx, "people-rows");
}

/** A household has one primary person: a save that marks `personId` primary unmarks everyone
 *  else, in the save's transaction (after `lockPeopleRows`). */
export async function clearOtherPrimaryPeople(
  tx: DbOrTx,
  personId: number,
): Promise<void> {
  await tx
    .update(schema.people)
    .set({ isPrimaryUser: false })
    .where(
      and(
        eq(schema.people.isPrimaryUser, true),
        ne(schema.people.id, personId),
      ),
    );
}
