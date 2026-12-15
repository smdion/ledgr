/** What the move to one glide path per profile set aside, and its notes (`growth_model_merge`),
 *  as the Retirement screen reads and acts on them: use a set-aside mix for a profile, discard
 *  it, or dismiss a note. Each write holds the setting row's lock and checks the read's revision. */
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { z } from "zod/v4";
import type {
  discardSetAsideInputSchema,
  dismissNoteInputSchema,
  GrowthModelSetAside,
  useSetAsideInputSchema,
} from "@/lib/config/growth-model.schema";
import { GLIDE_PATH_KEYS } from "@/lib/constants/glide-path";
import type { Db, DbOrTx } from "@/lib/db";
import { GROWTH_MODEL_MERGE_KEY } from "@/lib/db/migrate/v0113-growth-model";
import * as schema from "@/lib/db/schema";
import { storedMixRows, wireMix } from "@/lib/pure/simulation/growth-edit";
import type { MixIssue } from "@/lib/pure/simulation/growth-model";
import {
  customSetAside,
  mergeView,
  readableNotes,
  readMerge,
  replacedAt,
  setAsideEntries,
  setAsideIssue,
  type StoredMerge,
} from "@/lib/pure/simulation/growth-merge";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { lockedRow } from "@/server/data/lock-row";
import { upsertSetting } from "@/server/data/settings";
import {
  activeIdsOf,
  checkRevision,
  loadGrowthClasses,
  revisionOf,
} from "./growth-model-edit";

const SYSTEM_KEYS = GLIDE_PATH_KEYS.filter((k) => k !== "custom");

function mergeRow(db: DbOrTx) {
  const s = schema.appSettings;
  return db
    .select()
    .from(s)
    .where(eq(s.key, GROWTH_MODEL_MERGE_KEY))
    .then(firstRow);
}

/** The set-aside mixes and notes, with whether each mix can be used today. */
export async function getSetAside(db: Db): Promise<GrowthModelSetAside> {
  const [row, classes] = await Promise.all([
    mergeRow(db),
    loadGrowthClasses(db),
  ]);
  const value = row?.value ?? null;
  return {
    ...mergeView(readMerge(value), activeIdsOf(classes), SYSTEM_KEYS),
    revision: revisionOf(value),
  };
}

const SET_ASIDE = "set-aside glide path";

/** Why a set-aside entry can't become a profile's glide path, by its issue. */
const CANT_USE: Record<Exclude<MixIssue, "none">, string> = {
  no_rows:
    "This glide path couldn't be read, or names a preset this version doesn't have.",
  off_100: "This glide path doesn't add up to 100% at every age.",
  gone_class:
    "This glide path names an asset class that is gone or turned off.",
};

const gone = (what: string) =>
  new TRPCError({
    code: "NOT_FOUND",
    message: `That ${what} is gone. Reload.`,
  });

/** Changes the stored lists in one transaction, under the setting row's lock. */
async function changeMerge(
  db: Db,
  item: { expectedRevision: string; what: string },
  change: (
    tx: DbOrTx,
    merge: StoredMerge,
  ) => StoredMerge | Promise<StoredMerge>,
) {
  await db.transaction(async (tx) => {
    const found = await mergeRow(tx);
    const row = found && (await lockedRow(tx, schema.appSettings, found.id));
    checkRevision(item.expectedRevision, revisionOf(row?.value ?? null));
    if (!row) throw gone(item.what);
    const next = await change(tx, readMerge(row.value));
    await upsertSetting(tx, GROWTH_MODEL_MERGE_KEY, next);
  });
  return getSetAside(db);
}

/** Makes a set-aside mix the profile's Custom glide path (a set-aside preset is picked
 *  instead); the profile's previous Custom rows take the entry's place, so nothing is lost. */
export function useSetAside(
  db: Db,
  input: z.infer<typeof useSetAsideInputSchema>,
) {
  return changeMerge(db, { ...input, what: SET_ASIDE }, async (tx, merge) => {
    const entry = setAsideEntries(merge).find((e) => e.index === input.index);
    if (!entry) throw gone(SET_ASIDE);
    const active = activeIdsOf(await loadGrowthClasses(tx));
    const preset = SYSTEM_KEYS.find((k) => k === entry.preset);
    const issue = setAsideIssue(entry, active, SYSTEM_KEYS);
    if (issue !== "none")
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `${CANT_USE[issue]} Discard it, or pick the profile's glide path yourself.`,
      });
    const id = input.retirementProfileId;
    const r = schema.retirementProfiles;
    if (!(await lockedRow(tx, r, id)))
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Retirement profile not found",
      });
    // setAsideIssue above holds a preset entry to a system key.
    if (!entry.mix) {
      if (preset)
        await tx.update(r).set({ glidePath: preset }).where(eq(r.id, id));
      return { ...merge, setAside: replacedAt(merge.setAside, entry.index) };
    }
    const c = schema.retirementProfileGlidePaths;
    const previous = glidePathFromRows(
      await tx.select().from(c).where(eq(c.profileId, id)),
    );
    await tx.delete(c).where(eq(c.profileId, id));
    await tx.insert(c).values(
      storedMixRows(wireMix(entry.mix)).map((row) => ({
        ...row,
        profileId: id,
      })),
    );
    await tx.update(r).set({ glidePath: "custom" }).where(eq(r.id, id));
    const kept = previous.length > 0 ? customSetAside(previous) : undefined;
    return {
      ...merge,
      setAside: replacedAt(merge.setAside, entry.index, kept),
    };
  });
}

/** Drops one set-aside mix for good. */
export function discardSetAside(
  db: Db,
  input: z.infer<typeof discardSetAsideInputSchema>,
) {
  return changeMerge(db, { ...input, what: SET_ASIDE }, (_tx, merge) => {
    if (!setAsideEntries(merge).some((e) => e.index === input.index))
      throw gone(SET_ASIDE);
    return { ...merge, setAside: replacedAt(merge.setAside, input.index) };
  });
}

/** Clears one note this version can read; one it can't stays stored. */
export function dismissNote(
  db: Db,
  input: z.infer<typeof dismissNoteInputSchema>,
) {
  return changeMerge(db, { ...input, what: "note" }, (_tx, merge) => {
    if (!readableNotes(merge).some((n) => n.index === input.index))
      throw gone("note");
    return { ...merge, notes: replacedAt(merge.notes, input.index) };
  });
}
