/** The stored "Changes by year" sets, one row per kind and Retirement Profile, and the household's
 *  Brokerage set: read as stored, and written with the entries that can't be read kept. */
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { firstRow } from "@/lib/utils/first-row";
import type { Db, DbOrTx } from "@/lib/db";
import { personForSave } from "@/server/services/household/person-for-save";
import { performanceAccountForSave } from "@/server/services/household/performance-account-for-save";
import {
  savedSetRows,
  storedRows,
  unreadableYear,
} from "./saved-override-rows";

/** Which saved set: a Retirement Profile's changes of one kind, or the household's planned
 *  Brokerage events. */
type SavedSet =
  | { overrideType: "accumulation" | "decumulation"; profileId: number }
  | { overrideType: "brokerage" };
type SavedSetKind = SavedSet["overrideType"];

const SETS = schema.projectionOverrides;
const isHouseholds = isNull(SETS.profileId);

const isSet = (set: SavedSet) =>
  and(
    eq(SETS.overrideType, set.overrideType),
    "profileId" in set ? eq(SETS.profileId, set.profileId) : isHouseholds,
  );

/** One saved set as stored; [] when none. */
export function storedSet(db: DbOrTx, set: SavedSet) {
  return db
    .select({ overrides: SETS.overrides })
    .from(SETS)
    .where(isSet(set))
    .then((r) => r[0]?.overrides ?? []);
}

/** The ids a set names in `field`: each Brokerage event's, or each year
 *  row's lump sums' (the engine reads only the id). */
function namedIds(kind: SavedSetKind, set: unknown, field: TargetField) {
  const named = NAMING_ENTRIES[kind](set).map((entry) => entry[field]);
  return named.filter((id): id is number => typeof id === "number");
}

/** Each id field an entry names, and the check a save sends its ids
 *  through. */
const TARGET_CHECKS = [
  ["targetOwnerPersonId", personForSave],
  ["targetPerformanceAccountId", performanceAccountForSave],
] as const;
type TargetField = (typeof TARGET_CHECKS)[number][0];

const lumpSumsOf = (set: unknown) =>
  storedRows(set).flatMap((row) => storedRows(row.lumpSums));

/** Each kind's entries that name an owner or an account, and what a refused
 *  save says it doesn't save. */
const NAMING_ENTRIES: Record<
  SavedSetKind,
  (set: unknown) => Record<string, unknown>[]
> = {
  accumulation: lumpSumsOf,
  decumulation: lumpSumsOf,
  brokerage: storedRows,
};
const SAVED_TEXT: Record<SavedSetKind, string> = {
  accumulation: "this lump sum",
  decumulation: "this lump sum",
  brokerage: "this Brokerage change",
};

/** A save names owners and performance accounts by id: refused for one not
 *  among the household's, unless the stored set already holds that id. */
async function refuseUnknownTargets(
  tx: DbOrTx,
  kind: SavedSetKind,
  saved: unknown,
  stored: unknown,
) {
  for (const [field, forSave] of TARGET_CHECKS) {
    const held = new Set(namedIds(kind, stored, field));
    for (const sent of new Set(namedIds(kind, saved, field)))
      await forSave(
        tx,
        { sent, stored: held.has(sent) ? sent : undefined },
        SAVED_TEXT[kind],
      );
  }
}

/** A lump sum or Brokerage event with the owner, account and tax side its sender may leave out
 *  (an event always sends its side), as the plan reads it without them. An owner id goes only
 *  beside an account id: null there means joint, and nothing reads it without one. */
const wholeTarget = (entry: Record<string, unknown>) => {
  const lacks = (key: string) => entry[key] === undefined;
  return {
    ...entry,
    ...(lacks("taxType") && { taxType: "traditional" }),
    ...(lacks("targetOwnerName") && { targetOwnerName: "" }),
    ...(lacks("targetPerformanceAccountId") && {
      targetPerformanceAccountId: null,
    }),
    ...(typeof entry.targetPerformanceAccountId === "number" &&
      lacks("targetOwnerPersonId") && { targetOwnerPersonId: null }),
  };
};

const withWholeLumpSums = (row: Record<string, unknown>) =>
  row.lumpSums === undefined
    ? row
    : { ...row, lumpSums: storedRows(row.lumpSums).map(wholeTarget) };

/** Each kind's entry with its targets whole. */
const WHOLE_ENTRY: Record<
  SavedSetKind,
  (entry: Record<string, unknown>) => Record<string, unknown>
> = {
  accumulation: withWholeLumpSums,
  decumulation: withWholeLumpSums,
  brokerage: wholeTarget,
};

/** The stored entries that can't be read and that `saved` doesn't type again: a save of one year
 *  never drops another year unseen. A household's Brokerage event isn't typed again by its year
 *  alone. */
function stillUnreadable(
  set: SavedSet,
  saved: readonly Record<string, unknown>[],
  stored: unknown,
) {
  const typed = new Set(
    "profileId" in set ? saved.map((row) => String(row.year)) : [],
  );
  return savedSetRows(set.overrideType, stored).unreadable.filter(
    (entry) => !typed.has(unreadableYear(entry)),
  );
}

/** Stores a set's entries as `user`, or deletes it when none are left: its stored row then. */
async function writeSet(
  tx: DbOrTx,
  user: string,
  set: SavedSet,
  entries: unknown[],
) {
  if (entries.length === 0) {
    await tx.delete(SETS).where(isSet(set));
    return null;
  }
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- an entry that can't be read goes back as it was stored
  const overrides = entries as Record<string, unknown>[];
  return tx
    .insert(SETS)
    .values({ ...set, overrides, createdBy: user })
    .onConflictDoUpdate({
      // The unique index that holds this set to one row.
      ...("profileId" in set
        ? { target: [SETS.profileId, SETS.overrideType] }
        : { target: SETS.overrideType, targetWhere: isHouseholds }),
      set: { overrides, updatedBy: user },
    })
    .returning()
    .then(firstRow);
}

/** Stores an editor's set, with the entries it was shown but can't read kept (`stillUnreadable`). */
export function storeSet(
  db: Db,
  user: string,
  set: SavedSet,
  saved: Record<string, unknown>[],
) {
  const kind = set.overrideType;
  return db.transaction(async (tx) => {
    const stored = await storedSet(tx, set);
    await refuseUnknownTargets(tx, kind, saved, stored);
    return writeSet(tx, user, set, [
      ...saved.map(WHOLE_ENTRY[kind]),
      ...stillUnreadable(set, saved, stored),
    ]);
  });
}

/** Deletes a set's entries that can't be read. */
export function deleteUnreadable(db: Db, user: string, set: SavedSet) {
  return db.transaction(async (tx) => {
    const { rows } = savedSetRows(set.overrideType, await storedSet(tx, set));
    return writeSet(tx, user, set, rows);
  });
}
