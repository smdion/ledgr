/**
 * A Retirement Profile's growth model as its screen reads and edits it: its growth choice, the
 * profile's own Custom rows and the household's typed rates, and the profiles whose choice isn't
 * made. Each write holds the profile row's lock and returns the model as read after it; a save of
 * rows makes their choice and checks the read's revision.
 */
import { createHash } from "crypto";
import { asc, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  glidePathKeySchema,
  type ProfileGrowthModel,
  type saveCustomGlidePathInputSchema,
  type saveTypedRatesInputSchema,
  type setGrowthChoiceInputSchema,
  type setReturnSourceInputSchema,
  type TypedRate,
  type UnansweredGrowth,
} from "@/lib/config/growth-model.schema";
import type { z } from "zod/v4";
import type { Db, DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import { GLIDE_PATH_KEYS, type GlidePathKey } from "@/lib/constants/glide-path";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import {
  refusedMixClasses,
  storedMixRows,
  storedTypedRates,
  typedRatesMissing,
  wireMix,
  type WireMixRow,
} from "@/lib/pure/simulation/growth-edit";
import { mixIssueOf } from "@/lib/pure/simulation/growth-model";
import {
  computeCurrentStockAllocationPercent,
  glidePathFromRows,
} from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { lockedRow } from "@/server/data/lock-row";
import type { RequestScope } from "@/server/data/request-scope";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import { publishedLimit } from "./built-in-mix";
import {
  growthLine,
  listTypedRates,
  loadChoiceMix,
  loadGrowthModel,
  returnsOf,
} from "./growth-model";
import { pickOwnRates } from "./pick-own-rates";
import { readReturnSource } from "./run-asset-classes";

/** What a read needs of the request: its database and scope. */
type Ctx = { db: Db; scope: RequestScope };

/** Every asset class, in display order. */
export function loadGrowthClasses(db: DbOrTx) {
  const a = schema.assetClassParams;
  return db
    .select({ id: a.id, name: a.name, isActive: a.isActive })
    .from(a)
    .orderBy(asc(a.sortOrder), asc(a.id));
}
type GrowthClass = Awaited<ReturnType<typeof loadGrowthClasses>>[number];

/** Every asset class in display order and the composition buckets that say which hold stocks,
 *  in one read. */
async function loadClassesWithBuckets(db: DbOrTx) {
  const a = schema.assetClassParams;
  const b = schema.assetClassBuckets;
  const rows = await db
    .select({ id: a.id, name: a.name, isActive: a.isActive, bucket: b.bucket })
    .from(a)
    .leftJoin(b, eq(b.assetClassId, a.id))
    .orderBy(asc(a.sortOrder), asc(a.id));
  const classes = new Map<number, GrowthClass>();
  for (const { id, name, isActive } of rows)
    classes.set(id, { id, name, isActive });
  return {
    classes: [...classes.values()],
    classBucketRows: rows.flatMap((r) =>
      r.bucket === null ? [] : [{ assetClassId: r.id, bucket: r.bucket }],
    ),
  };
}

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

function customRowsOf(db: DbOrTx, profileId: number) {
  const c = schema.retirementProfileGlidePaths;
  return db.select().from(c).where(eq(c.profileId, profileId));
}

/** What a stale tab is refused by: the choice and the Custom rows as stored. */
const profileRevision = (
  row: { growthChoice: string | null },
  custom: readonly WireMixRow[],
) => revisionOf({ growthChoice: row.growthChoice, custom });

/** The rows a choice's own are read from: the profile's Custom mix, today's asset classes, the typed
 *  rates and the primary person's age today (null with no plan). */
type ChoiceRows = {
  custom: readonly GlidePathEntry[];
  activeIds: ReadonlySet<number>;
  typed: readonly TypedRate[];
  currentAge: number | null;
};

/** Why a choice can't be made until its own rows are saved, or null: Custom's must add up with
 *  today's classes, and the typed rates must cover today's age. A published choice needs none. */
function rowsMissing(choice: GlidePathKey, rows: ChoiceRows): string | null {
  const { mixFrom, growsAt } = GLIDE_PATH_PICKS[choice];
  if (growsAt === "typed")
    return typedRatesMissing(
      rows.typed.map((r) => r.age),
      rows.currentAge,
    );
  return mixFrom === "profile" &&
    mixIssueOf(rows.custom, rows.activeIds) !== "none"
    ? "This profile has no Custom glide path that adds up to 100% with today's asset classes. Save one on the profile first."
    : null;
}

const choicesThatNeedRows = (rows: ChoiceRows) =>
  GLIDE_PATH_KEYS.filter((key) => rowsMissing(key, rows) !== null);

/** The Retirement Profiles with no growth choice, by name, each with the mix its Simulation ran on
 *  until now, and whether the household typed the growth rates its plans grew at. */
export async function listUnansweredGrowth({
  db,
  scope,
}: Ctx): Promise<UnansweredGrowth> {
  const r = schema.retirementProfiles;
  const [profiles, typed, classes] = await Promise.all([
    db
      .select({ id: r.id, name: r.name, glidePath: r.glidePath })
      .from(r)
      .where(isNull(r.growthChoice))
      .orderBy(asc(r.name), asc(r.id)),
    listTypedRates(db),
    loadGrowthClasses(db),
  ]);
  const activeIds = activeIdsOf(classes);
  return {
    profiles: await Promise.all(
      profiles.map(async ({ id, name, glidePath }) => {
        const before = glidePathKeySchema.safeParse(glidePath);
        const [plan, custom] = await Promise.all([
          profilePlanAges(db, scope.asOf, id, scope),
          customRowsOf(db, id),
        ]);
        return {
          id,
          name,
          simulation: before.success ? before.data : null,
          needRows: choicesThatNeedRows({
            custom: glidePathFromRows(custom),
            activeIds,
            typed,
            currentAge: plan && plan.currentAge,
          }),
        };
      }),
    ),
    typedRates: typed.length > 0,
  };
}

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
  const plan = await profilePlanAges(db, ctx.scope.asOf, profileId, ctx.scope);
  const retirementAge = plan && planWithdrawalsStartAge(plan);
  const [model, stored, { classes, classBucketRows }, typed, onTypedRates] =
    await Promise.all([
      loadGrowthModel(db, profileId, retirementAge),
      customRowsOf(db, profileId),
      loadClassesWithBuckets(db),
      listTypedRates(db),
      db.select({ id: r.id }).from(r).where(eq(r.growthChoice, "typedRates")),
    ]);
  const customMix = glidePathFromRows(stored);
  const custom = wireMix(customMix);
  const rows = wireMix(model.mix);
  const customStart =
    custom.length > 0
      ? custom
      : rows.length > 0
        ? rows
        : wireMix(
            (
              await loadChoiceMix(
                db,
                DEFAULT_SIMULATION.preset,
                profileId,
                retirementAge,
                classes.filter((c) => c.isActive),
              )
            ).mix,
          );
  const mixFrom =
    model.growthChoice && GLIDE_PATH_PICKS[model.growthChoice].mixFrom;
  return {
    retirementProfileId: profileId,
    growthChoice: model.growthChoice,
    assetClasses: editorClasses(classes, rows, customStart),
    rows,
    customRows: custom.length > 0 ? custom : null,
    customStart,
    typedRates: {
      rows: typed,
      usedBy: onTypedRates.length,
      revision: revisionOf(typed),
    },
    needRows: choicesThatNeedRows({
      custom: customMix,
      activeIds: activeIdsOf(classes),
      typed,
      currentAge: plan && plan.currentAge,
    }),
    source: model.source,
    limitedAges:
      model.source && mixFrom && mixFrom !== "profile"
        ? publishedLimit(mixFrom, plan)
        : null,
    ownRates: pickOwnRates(model, plan),
    stocksNowPercent: plan
      ? computeCurrentStockAllocationPercent(
          { mix: model.mix, classBucketRows },
          plan.currentAge,
        )
      : null,
    mixIssue: model.mixIssue,
    rates: plan ? growthLine(model, plan, plan.inflationRate).line : [],
    revision: profileRevision(row, custom),
    returns: {
      ...returnsOf(model),
      source: readReturnSource(row.returnSource),
    },
  };
}

/** The profile's row, locked until the transaction ends, with its Custom rows. */
async function lockedProfile(tx: DbOrTx, profileId: number) {
  const row = await lockedRow(tx, schema.retirementProfiles, profileId);
  if (!row) throw notFound();
  const mix = glidePathFromRows(await customRowsOf(tx, profileId));
  return { row, mix, custom: wireMix(mix) };
}

/** The choice can run today: its own rows are saved, and a system glide path's row exists. */
async function assertPickable(
  tx: DbOrTx,
  growthChoice: GlidePathKey,
  custom: readonly GlidePathEntry[],
  currentAge: number | null,
) {
  const refuse = (message: string) =>
    new TRPCError({ code: "PRECONDITION_FAILED", message });
  const missing = rowsMissing(growthChoice, {
    custom,
    activeIds: activeIdsOf(await loadGrowthClasses(tx)),
    typed: await listTypedRates(tx),
    currentAge,
  });
  if (missing) throw refuse(missing);
  const { mixFrom } = GLIDE_PATH_PICKS[growthChoice];
  if (mixFrom === "profile") return;
  const p = schema.simulationPresets;
  const row = await tx.select({ id: p.id }).from(p).where(eq(p.key, mixFrom));
  if (row.length === 0)
    throw refuse("This glide path is missing. Restart Ledgr to restore it.");
}

/** The primary person's age today as the profile's plan counts it; null with no plan. */
async function currentAgeUnder({ db, scope }: Ctx, profileId: number) {
  const plan = await profilePlanAges(db, scope.asOf, profileId, scope);
  return plan && plan.currentAge;
}

/** Makes the profile's growth choice; refused when it can't run today. */
export async function setProfileGrowthChoice(
  ctx: Ctx,
  input: z.infer<typeof setGrowthChoiceInputSchema>,
) {
  const id = input.retirementProfileId;
  const currentAge = await currentAgeUnder(ctx, id);
  await ctx.db.transaction(async (tx) => {
    const { mix } = await lockedProfile(tx, id);
    await assertPickable(tx, input.growthChoice, mix, currentAge);
    await tx
      .update(schema.retirementProfiles)
      .set({ growthChoice: input.growthChoice })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}

/** Picks where the profile's mix takes its returns. */
export async function setProfileReturnSource(
  ctx: Ctx,
  input: z.infer<typeof setReturnSourceInputSchema>,
) {
  const r = schema.retirementProfiles;
  const id = input.retirementProfileId;
  const saved = await ctx.db
    .update(r)
    .set({ returnSource: input.returnSource })
    .where(eq(r.id, id))
    .returning({ id: r.id });
  if (saved.length === 0) throw notFound();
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
      .set({ growthChoice: "custom" })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}

/** Replaces the household's typed rates and chooses them for the profile, in one transaction. Every
 *  profile already on them grows at the new ones. Refused when today's age would have no rate. */
export async function saveTypedRates(
  ctx: Ctx,
  input: z.infer<typeof saveTypedRatesInputSchema>,
) {
  const id = input.retirementProfileId;
  const missing = typedRatesMissing(
    input.rows.map((r) => r.age),
    await currentAgeUnder(ctx, id),
  );
  if (missing) throw new TRPCError({ code: "BAD_REQUEST", message: missing });
  await ctx.db.transaction(async (tx) => {
    const t = schema.returnRateTable;
    await lockedProfile(tx, id);
    checkRevision(input.expectedRevision, revisionOf(await listTypedRates(tx)));
    await tx.delete(t);
    await tx.insert(t).values(storedTypedRates(input.rows));
    await tx
      .update(schema.retirementProfiles)
      .set({ growthChoice: "typedRates" })
      .where(eq(schema.retirementProfiles.id, id));
  });
  return getProfileGrowthModel(ctx, id);
}
