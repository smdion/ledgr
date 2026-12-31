/**
 * The household-wide part of the growth model as Settings reads and edits it: the three system
 * glide paths, each with a way back to the published one. Each write checks the read's revision
 * and replaces the rows whole, in one transaction.
 */
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { z } from "zod/v4";
import type {
  resetSystemGlidePathInputSchema,
  saveSystemGlidePathInputSchema,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";
import {
  SYSTEM_GLIDE_PATH_KEYS,
  type SystemGlidePathKey,
} from "@/lib/constants/glide-path";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { Db, DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  storedMixRows,
  wireMix,
  type WireMixRow,
} from "@/lib/pure/simulation/growth-edit";
import { mixIssueOf } from "@/lib/pure/simulation/growth-model";
import { builtInMixOf } from "@/lib/pure/simulation/published-mix";
import { firstRow } from "@/lib/utils/first-row";
import {
  planWithdrawalsStartAge,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import { lockedRow } from "@/server/data/lock-row";
import type { RequestScope } from "@/server/data/request-scope";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import {
  ownVersionRows,
  publishedLimit,
  publishedMixes,
  publishedRows,
} from "./built-in-mix";
import { readGrowthChoice } from "./growth-model";
import {
  activeIdsOf,
  assertActiveClasses,
  checkRevision,
  editorClasses,
  loadGrowthClasses,
  revisionOf,
} from "./growth-model-edit";

type Classes = Awaited<ReturnType<typeof loadGrowthClasses>>;
/** What a read or write needs of the request: its database and scope. */
type Ctx = { db: Db; scope: RequestScope };

/** Each profile's growth choice as the readers take it; a profile with none is left out. */
async function profileChoices(db: DbOrTx) {
  const r = schema.retirementProfiles;
  const rows = await db.select({ growthChoice: r.growthChoice }).from(r);
  return rows
    .map((row) => readGrowthChoice(row).growthChoice)
    .filter((choice) => choice !== null);
}

const activeOf = (classes: Classes) => classes.filter((c) => c.isActive);

async function systemView(
  db: Db,
  key: SystemGlidePathKey,
  classes: Classes,
  usedBy: number,
  plan: PlanYears | null,
): Promise<SystemGlidePath> {
  const retirementAge = plan && planWithdrawalsStartAge(plan);
  const { mix: own } = await ownVersionRows(db, key);
  const isOwnVersion = own.length > 0;
  const published = publishedRows(key, retirementAge, activeOf(classes));
  const { shortName, source } = builtInMixOf(publishedMixes(), key);
  const rows = wireMix(isOwnVersion ? own : published.mix);
  return {
    key,
    assetClasses: editorClasses(classes, rows),
    rows,
    mixIssue: isOwnVersion
      ? mixIssueOf(own, activeIdsOf(classes))
      : published.mixIssue,
    usedBy,
    isOwnVersion,
    published: { shortName, source },
    retirementAge,
    limitedAges: isOwnVersion ? null : publishedLimit(key, plan),
    revision: revisionOf(wireMix(own)),
  };
}

/** The system glide paths named, in display order, each with the profiles on it and, while
 *  published, its line for the active profile. */
async function systemGlidePaths(
  { db, scope }: Ctx,
  keys: readonly SystemGlidePathKey[],
) {
  const profile = await loadActiveRetirementProfile(scope);
  const [classes, choices, plan] = await Promise.all([
    loadGrowthClasses(db),
    profileChoices(db),
    profile && profilePlanAges(db, scope.asOf, profile.id, scope),
  ]);
  return Promise.all(
    keys.map((key) =>
      systemView(
        db,
        key,
        classes,
        choices.filter((c) => GLIDE_PATH_PICKS[c].mixFrom === key).length,
        plan,
      ),
    ),
  );
}

/** The three system glide paths: More stocks, Balanced, Fewer stocks. */
export const listSystemGlidePaths = (ctx: Ctx) =>
  systemGlidePaths(ctx, SYSTEM_GLIDE_PATH_KEYS);

async function systemGlidePath(ctx: Ctx, key: SystemGlidePathKey) {
  const [one] = await systemGlidePaths(ctx, [key]);
  if (!one) throw new Error(`No glide path read for ${key}`);
  return one;
}

/** Replaces the household's own rows for a system glide path under its preset row's lock; no rows
 *  leaves the published mix. */
async function writeSystemRows(
  ctx: Ctx,
  key: SystemGlidePathKey,
  expectedRevision: string | undefined,
  rowsFor: (tx: DbOrTx) => Promise<WireMixRow[]>,
) {
  await ctx.db.transaction(async (tx) => {
    const p = schema.simulationPresets;
    const found = await tx
      .select({ id: p.id })
      .from(p)
      .where(eq(p.key, key))
      .then(firstRow);
    const preset = found && (await lockedRow(tx, p, found.id));
    if (!preset)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This glide path is missing. Restart Ledgr to restore it.",
      });
    const { mix: own } = await ownVersionRows(tx, key);
    checkRevision(expectedRevision, revisionOf(wireMix(own)));
    const rows = storedMixRows(await rowsFor(tx));
    const g = schema.simulationPresetGlidePaths;
    await tx.delete(g).where(eq(g.presetId, preset.id));
    if (rows.length > 0)
      await tx
        .insert(g)
        .values(rows.map((r) => ({ ...r, presetId: preset.id })));
  });
  return systemGlidePath(ctx, key);
}

/** Saves the household's own version of a system glide path: every profile on it changes. */
export function saveSystemGlidePath(
  ctx: Ctx,
  input: z.infer<typeof saveSystemGlidePathInputSchema>,
) {
  return writeSystemRows(ctx, input.key, input.expectedRevision, async (tx) => {
    await assertActiveClasses(tx, input.rows);
    return input.rows;
  });
}

/** Goes back to the published mix; refused when it names a class that is gone or turned off. */
export function resetSystemGlidePath(
  ctx: Ctx,
  input: z.infer<typeof resetSystemGlidePathInputSchema>,
) {
  return writeSystemRows(ctx, input.key, input.expectedRevision, async (tx) => {
    const classes = await loadGrowthClasses(tx);
    const { missing } = publishedRows(input.key, null, activeOf(classes));
    const { shortName } = builtInMixOf(publishedMixes(), input.key);
    if (missing.length > 0)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `${shortName} uses ${missing.join(", ")}, which no longer exists or is turned off.`,
      });
    return [];
  });
}
