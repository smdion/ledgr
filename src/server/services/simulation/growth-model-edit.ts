/**
 * A Retirement Profile's growth model as its screen reads and edits it: the pick, the growth
 * choice and the profile's own Custom rows. Each write checks the read's revision under the
 * profile row's lock, so a stale tab is refused, and returns the model as read after it.
 */
import { createHash } from "crypto";
import { asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type {
  ProfileGrowthModel,
  saveCustomGlidePathInputSchema,
  setGlidePathInputSchema,
  setGrowthInputSchema,
} from "@/lib/config/growth-model.schema";
import type { z } from "zod/v4";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { PlanYears } from "@/lib/pure/household/household-timeline";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import {
  ratesWithoutAges,
  refusedMixClasses,
  storedMixRows,
  wireMix,
  type WireMixRow,
} from "@/lib/pure/simulation/growth-edit";
import { mixIssueOf } from "@/lib/pure/simulation/growth-model";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { lockedRow } from "@/server/data/lock-row";
import { prepareProjectionRun } from "@/server/services/projection/projection-run";
import { growthModelView, loadGrowthModel } from "./growth-model";

/** What a read needs of the request: its database and scope (the engine payload's). */
type Ctx = Parameters<typeof prepareProjectionRun>[0];

/** Every asset class, in display order. */
export function loadGrowthClasses(db: DbOrTx) {
  const a = schema.assetClassParams;
  return db
    .select({ id: a.id, name: a.name, isActive: a.isActive })
    .from(a)
    .orderBy(asc(a.sortOrder), asc(a.id));
}
type GrowthClass = Awaited<ReturnType<typeof loadGrowthClasses>>[number];

export const activeIdsOf = (classes: readonly GrowthClass[]) =>
  new Set(classes.filter((c) => c.isActive).map((c) => c.id));

/** An editor's columns: the active classes, and a turned-off one the shown rows still name. */
export function editorClasses(
  classes: readonly GrowthClass[],
  ...mixes: readonly (readonly WireMixRow[])[]
) {
  const named = new Set(
    mixes.flat().flatMap((r) => r.allocations.map((a) => a.assetClassId)),
  );
  return classes.filter((c) => c.isActive || named.has(c.id));
}

/** The revision a read hands out and a save sends back: a digest of what the save replaces. */
export const revisionOf = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** CONFLICT when the read a save started from differs from what is stored now. */
export function checkRevision(expected: string | undefined, stored: string) {
  if (expected !== undefined && expected !== stored)
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "This was changed in another tab or by someone else. Reload it, then save again.",
    });
}

/** BAD_REQUEST when a glide path names a class that isn't active or leaves one out. */
export async function assertActiveClasses(
  tx: DbOrTx,
  rows: readonly WireMixRow[],
) {
  const why = refusedMixClasses(rows, activeIdsOf(await loadGrowthClasses(tx)));
  if (why) throw new TRPCError({ code: "BAD_REQUEST", message: why });
}

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Retirement profile not found" });

/** The plan's ages under the profile, read from the engine's own payload; null when the
 *  engine has no plan (no primary person, or no settings row). */
async function profilePlanYears(
  ctx: Ctx,
  profileId: number,
): Promise<PlanYears | null> {
  const { payload } = await prepareProjectionRun(ctx, {
    selection: { retirement: profileId },
  });
  if (!payload) return null;
  const { asOfDate, currentAge, retirementYear, projectionEndYear } =
    payload.baseEngineInput;
  return { asOfDate, currentAge, retirementYear, projectionEndYear };
}

function customRowsOf(db: DbOrTx, profileId: number) {
  const c = schema.retirementProfileGlidePaths;
  return db.select().from(c).where(eq(c.profileId, profileId));
}

/** What a stale tab is refused by: the pick, the growth choice and the Custom rows as stored. */
const profileRevision = (
  row: { glidePath: string; growth: string },
  custom: readonly WireMixRow[],
) => revisionOf({ glidePath: row.glidePath, growth: row.growth, custom });

/** The profile's growth model as its screen reads it. */
export async function getProfileGrowthModel(
  ctx: Ctx,
  profileId: number,
): Promise<ProfileGrowthModel> {
  const { db } = ctx;
  const r = schema.retirementProfiles;
  const row = await db
    .select()
    .from(r)
    .where(eq(r.id, profileId))
    .then(firstRow);
  if (!row) throw notFound();
  const [model, stored, classes, plan] = await Promise.all([
    loadGrowthModel(db, profileId),
    customRowsOf(db, profileId),
    loadGrowthClasses(db),
    profilePlanYears(ctx, profileId),
  ]);
  const custom = wireMix(glidePathFromRows(stored));
  const rows = wireMix(model.mix);
  return {
    retirementProfileId: profileId,
    glidePath: model.glidePath,
    growth: model.growth,
    assetClasses: editorClasses(classes, rows, custom),
    rows,
    customRows: custom.length > 0 ? custom : null,
    ...(plan
      ? growthModelView(model, plan)
      : {
          mixIssue: model.mixIssue,
          rates: ratesWithoutAges(model.growth, model.returnTable),
        }),
    notes: model.unreadable,
    revision: profileRevision(row, custom),
  };
}

/** The profile's row, locked until the transaction ends, with its Custom rows. */
async function lockedProfile(tx: DbOrTx, profileId: number) {
  const row = await lockedRow(tx, schema.retirementProfiles, profileId);
  if (!row) throw notFound();
  const mix = glidePathFromRows(await customRowsOf(tx, profileId));
  return { row, mix, custom: wireMix(mix) };
}

/** The pick can run today: Custom's rows add up with today's classes; a system glide path's
 *  row exists. */
async function assertPickable(
  tx: DbOrTx,
  glidePath: GlidePathKey,
  custom: readonly GlidePathEntry[],
) {
  const refuse = (message: string) =>
    new TRPCError({ code: "PRECONDITION_FAILED", message });
  if (glidePath === "custom") {
    const active = activeIdsOf(await loadGrowthClasses(tx));
    if (mixIssueOf(custom, active) !== "none")
      throw refuse(
        "This profile has no Custom glide path that adds up to 100% with today's asset classes. Save one first.",
      );
    return;
  }
  const p = schema.simulationPresets;
  const row = await tx.select({ id: p.id }).from(p).where(eq(p.key, glidePath));
  if (row.length === 0)
    throw refuse("This glide path is missing. Restart Ledgr to restore it.");
}

/** Picks a system glide path or Custom; refused when the pick can't run today. */
export async function setProfileGlidePath(
  ctx: Ctx,
  input: z.infer<typeof setGlidePathInputSchema>,
) {
  const id = input.retirementProfileId;
  await ctx.db.transaction(async (tx) => {
    const { mix } = await lockedProfile(tx, id);
    await assertPickable(tx, input.glidePath, mix);
    await tx
      .update(schema.retirementProfiles)
      .set({ glidePath: input.glidePath })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}

/** Sets what the profile grows at: the fixed-rate table or its glide path's rate. */
export async function setProfileGrowth(
  ctx: Ctx,
  input: z.infer<typeof setGrowthInputSchema>,
) {
  const id = input.retirementProfileId;
  await ctx.db.transaction(async (tx) => {
    await lockedProfile(tx, id);
    await tx
      .update(schema.retirementProfiles)
      .set({ growth: input.growth })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}

/** Replaces the profile's Custom rows and picks Custom, in one transaction. */
export async function saveCustomGlidePath(
  ctx: Ctx,
  input: z.infer<typeof saveCustomGlidePathInputSchema>,
) {
  const id = input.retirementProfileId;
  await ctx.db.transaction(async (tx) => {
    const { row, custom } = await lockedProfile(tx, id);
    checkRevision(input.expectedRevision, profileRevision(row, custom));
    await assertActiveClasses(tx, input.rows);
    const c = schema.retirementProfileGlidePaths;
    await tx.delete(c).where(eq(c.profileId, id));
    await tx
      .insert(c)
      .values(storedMixRows(input.rows).map((r) => ({ ...r, profileId: id })));
    await tx
      .update(schema.retirementProfiles)
      .set({ glidePath: "custom" })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}
