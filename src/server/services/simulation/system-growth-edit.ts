/**
 * The household-wide parts of the growth model as Settings reads and edits them: the three system
 * glide paths and the fixed-rate table, each with a way back to the published one. Each write
 * checks the read's revision under a row lock and replaces the rows whole.
 */
import { asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { z } from "zod/v4";
import type {
  GrowthRates,
  resetGrowthRatesInputSchema,
  resetSystemGlidePathInputSchema,
  saveGrowthRatesInputSchema,
  saveSystemGlidePathInputSchema,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";
import {
  SYSTEM_GLIDE_PATH_KEYS,
  type SystemGlidePathKey,
} from "@/lib/constants/glide-path";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { Db, DbOrTx } from "@/lib/db";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import * as schema from "@/lib/db/schema";
import {
  distinctRates,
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
import { ruleLine } from "@/lib/pure/simulation/growth-rule";
import { lockedRow, lockReturnRates } from "@/server/data/lock-row";
import type { RequestScope } from "@/server/data/request-scope";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import { upsertSetting } from "@/server/data/settings";
import { SK_SIMULATION_CENTRE_ON_RATE_TABLE } from "@/lib/constants/settings-keys";
import {
  ownVersionRows,
  publishedLimit,
  publishedMixes,
  publishedRows,
} from "./built-in-mix";
import { readPick } from "./growth-model";
import { loadHouseholdAssumptions } from "./household-assumptions";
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

/** Each profile's pick as the readers take it. */
async function profilePicks(db: DbOrTx) {
  const r = schema.retirementProfiles;
  const rows = await db.select({ glidePath: r.glidePath }).from(r);
  return rows.map((row) => readPick(row));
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
  const [classes, picks, plan] = await Promise.all([
    loadGrowthClasses(db),
    profilePicks(db),
    profile && profilePlanAges(db, scope.asOf, profile.id, scope),
  ]);
  return Promise.all(
    keys.map((key) =>
      systemView(
        db,
        key,
        classes,
        picks.filter((p) => GLIDE_PATH_PICKS[p.glidePath].mixFrom === key)
          .length,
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

// ── The fixed-rate table ──

const rateText = (rate: string | number) => Number(rate).toFixed(6);

async function storedRates(db: DbOrTx) {
  const t = schema.returnRateTable;
  const rows = await db.select().from(t).orderBy(asc(t.age));
  return rows.map((r) => ({ age: r.age, rate: rateText(r.rateOfReturn) }));
}

/** The fixed rates: the typed table, or while it is empty the shipped rule with the active
 *  profile's line; the rule's source, the profiles, and whether the Simulation centres on it. */
export async function getGrowthRates(
  db: Db,
  scope: RequestScope,
): Promise<GrowthRates> {
  const [rows, picks, profile, assumptions] = await Promise.all([
    storedRates(db),
    profilePicks(db),
    loadActiveRetirementProfile(scope),
    loadHouseholdAssumptions(db),
  ]);
  const plan =
    rows.length > 0 || profile === null
      ? null
      : await profilePlanAges(db, scope.asOf, profile.id, scope);
  const rule = shippedGrowthRates();
  const retirementAge = plan && planWithdrawalsStartAge(plan);
  const line =
    rows.length > 0 || retirementAge === null
      ? rows
      : ruleLine(rule, retirementAge).map((r) => ({
          age: r.age,
          rate: rateText(r.rate),
        }));
  return {
    source: rows.length > 0 ? "table" : "rule",
    line,
    retirementAge,
    rule: {
      name: rule.sourceName,
      url: rule.sourceUrl,
      startAge: rule.startAge,
      startRate: rateText(rule.startRate),
      endRate: rateText(rule.endRate),
    },
    usedBy: picks.length,
    centreSimulation: assumptions.centreOnRateTable,
    revision: revisionOf(rows),
  };
}

/** Turns Settings' switch that centres every Simulation on the table on or off. */
export async function setSimulationCentre(
  db: Db,
  scope: RequestScope,
  on: boolean,
) {
  await upsertSetting(db, SK_SIMULATION_CENTRE_ON_RATE_TABLE, on);
  return getGrowthRates(db, scope);
}

/** Replaces the whole table under the return rates' lock; a row that repeats the rate before
 *  it goes. No rows: back to the shipped rule. */
async function writeRates(
  db: Db,
  scope: RequestScope,
  expectedRevision: string | undefined,
  rows: readonly { age: number; rate: string }[],
) {
  await db.transaction(async (tx) => {
    const t = schema.returnRateTable;
    await lockReturnRates(tx);
    checkRevision(expectedRevision, revisionOf(await storedRates(tx)));
    await tx.delete(t);
    if (rows.length > 0)
      await tx.insert(t).values(
        distinctRates(rows).map((r) => ({
          age: r.age,
          rateOfReturn: rateText(r.rate),
        })),
      );
  });
  return getGrowthRates(db, scope);
}

/** Saves the fixed-rate table: every profile's Fixed-return plan changes. */
export function saveGrowthRates(
  db: Db,
  scope: RequestScope,
  input: z.infer<typeof saveGrowthRatesInputSchema>,
) {
  return writeRates(db, scope, input.expectedRevision, input.rows);
}

/** Back to the shipped rule: the table is emptied in one transaction. */
export function resetGrowthRates(
  db: Db,
  scope: RequestScope,
  input: z.infer<typeof resetGrowthRatesInputSchema>,
) {
  return writeRates(db, scope, input.expectedRevision, []);
}
