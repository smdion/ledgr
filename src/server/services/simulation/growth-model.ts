/** A Retirement Profile's growth model: its one glide path (a system one in
 *  `mc_preset_glide_paths`, or its own Custom rows), its growth choice (the return table, or the
 *  mix's median rate), and the one household-wide set of asset-class figures, spread and clamp. */
import { asc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { GLIDE_PATH_KEYS, type GlidePathKey } from "@/lib/constants/glide-path";
import {
  DEFAULT_GROWTH_CHOICE,
  GROWTH_CHOICES,
  type GrowthChoice,
  type GrowthRateSource,
} from "@/lib/constants/growth-choice";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { listCorrelationPairs } from "@/server/data/asset-class-correlations";
import { resolveRetirementProfileId } from "@/server/data/retirement-profiles";
import {
  planEndAge,
  planRetirementAge,
  type PlanAges,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import { ruleLine, type GrowthRule } from "@/lib/pure/simulation/growth-rule";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import { simulationNotConfigured } from "@/lib/pure/simulation/monte-carlo";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { resolveInflationRisk } from "@/lib/pure/simulation/inflation-risk";
import { medianReturnRates } from "@/lib/pure/simulation/median-return-rates";
import {
  growthRatesView,
  mixIssueOf,
  type MixIssue,
} from "@/lib/pure/simulation/growth-model";
import {
  accumulationAverageRate,
  firstAgeAboveShipped,
  type GrowthAboveShipped,
  type ReturnBand,
} from "@/lib/pure/simulation/return-rate-breakpoints";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { toNumber } from "@/lib/utils/numbers";
import {
  applyAssetClassOverrides,
  householdAssumptionsFrom,
  loadHouseholdAssumptions,
  type AssetClassOverride,
} from "./household-assumptions";

/** The app settings the request has already read (the engine payload's name), so the model reads
 *  its household assumptions from them and not again. */
export type GrowthReads = {
  allAppSettings: readonly { key: string; value: unknown }[];
};

const glidePathKey = z.enum(GLIDE_PATH_KEYS);
const growthChoice = z.enum(GROWTH_CHOICES);

type AssetClass = {
  id: number;
  name: string;
  meanReturn: number;
  stdDev: number;
};

export type GrowthModel = {
  /** The profile read; null when none (a household with no profile). */
  profileId: number | null;
  /** The pick: a stored key this version doesn't know reads as `default`. */
  glidePath: GlidePathKey;
  growth: GrowthChoice;
  /** The pick's name, by its key (SIMULATION_PRESET_LABELS); the name a row stores is not read. */
  label: string;
  /** Custom always; a system glide path only while its row exists. */
  found: boolean;
  /** The mix by age in effect. */
  mix: GlidePathEntry[];
  mixIssue: MixIssue;
  /** Active asset classes as stored. */
  dbAssetClasses: AssetClass[];
  savedAssetOverrides: AssetClassOverride[];
  /** Active asset classes with the household's saved changes on top. */
  assetClasses: AssetClass[];
  correlations: { classAId: number; classBId: number; correlation: number }[];
  savedInflationOverrides: { stdDev?: number } | null;
  /** The saved inflation spread, else 1.2%. */
  inflationRisk: { stdDev: number };
  returnClampMin: number;
  returnClampMax: number;
  /** The household's return % table, by age; empty: the shipped rule applies. */
  returnTable: { age: number; rate: number }[];
  rule: GrowthRule;
  /** Why the Simulation can't run on this mix and these classes, or null when it can. */
  notConfigured: SimulationNotConfigured | null;
  /** Stored values this version couldn't read, each reading as its default. */
  unreadable: string[];
};

/** Reads the profile's pick and growth choice as the code knows them. */
export function readPick(
  profile: { glidePath: string; growth: string } | undefined,
) {
  const stored = profile?.glidePath;
  const pick = glidePathKey.safeParse(stored);
  const pickNote =
    profile && !pick.success
      ? `This profile's glide path "${stored}" is not one this version knows, so it uses Moderate.`
      : null;
  const choice = growthChoice.safeParse(profile?.growth);
  const growthNote =
    profile && !choice.success
      ? `This profile's growth choice "${profile.growth}" is not one this version knows, so it uses your growth rates.`
      : null;
  return {
    glidePath: pick.data ?? DEFAULT_SIMULATION.preset,
    growth: choice.data ?? DEFAULT_GROWTH_CHOICE,
    /** The glide path's own note, for a reader of the pick alone. */
    pickNote,
    unreadable: [pickNote, growthNote].filter((note) => note !== null),
  };
}

/** The mix a system glide path holds, and whether its row exists. */
async function loadSystemMix(db: Db, key: Exclude<GlidePathKey, "custom">) {
  const p = schema.simulationPresets;
  const row = await db.select().from(p).where(eq(p.key, key)).then(firstRow);
  if (!row) return { found: false, rows: [] };
  const g = schema.simulationPresetGlidePaths;
  const rows = await db.select().from(g).where(eq(g.presetId, row.id));
  return { found: true, rows };
}

async function loadCustomMix(db: Db, profileId: number | null) {
  if (profileId === null) return [];
  const c = schema.retirementProfileGlidePaths;
  return db.select().from(c).where(eq(c.profileId, profileId));
}

/** The rows of a pick: a system glide path's, or the profile's own Custom rows. */
async function loadPickMix(
  db: Db,
  key: GlidePathKey,
  profileId: number | null,
) {
  return key === "custom"
    ? { found: true, rows: await loadCustomMix(db, profileId) }
    : loadSystemMix(db, key);
}

/**
 * Everything a reader needs of one profile's glide path and growth. `profileId` null, or one
 * that names no profile, reads as Moderate on the return table. `previewKey` reads that glide
 * path in place of the profile's pick (a test of one glide path by its key).
 */
export async function loadGrowthModel(
  db: Db,
  profileId: number | null,
  reads?: GrowthReads,
  previewKey?: GlidePathKey,
): Promise<GrowthModel> {
  const r = schema.retirementProfiles;
  const [profile, activeClasses, correlations, assumptions, tableRows] =
    await Promise.all([
      profileId === null
        ? undefined
        : db.select().from(r).where(eq(r.id, profileId)).then(firstRow),
      db
        .select()
        .from(schema.assetClassParams)
        .where(eq(schema.assetClassParams.isActive, true))
        .orderBy(asc(schema.assetClassParams.sortOrder)),
      listCorrelationPairs(db),
      reads
        ? householdAssumptionsFrom(reads.allAppSettings)
        : loadHouseholdAssumptions(db),
      db
        .select()
        .from(schema.returnRateTable)
        .orderBy(asc(schema.returnRateTable.age)),
    ]);
  const { savedAssetOverrides, savedInflationOverrides, clamp } = assumptions;
  const pick = readPick(profile);
  if (previewKey) pick.glidePath = previewKey;
  const mixRows = await loadPickMix(db, pick.glidePath, profile?.id ?? null);
  const dbAssetClasses = activeClasses.map((ac) => ({
    id: ac.id,
    name: ac.name,
    meanReturn: toNumber(ac.meanReturn),
    stdDev: toNumber(ac.stdDev),
  }));
  const assetClasses = applyAssetClassOverrides(
    dbAssetClasses,
    savedAssetOverrides,
  );
  const mix = glidePathFromRows(mixRows.rows);
  return {
    profileId: profile?.id ?? null,
    glidePath: pick.glidePath,
    growth: pick.growth,
    label: SIMULATION_PRESET_LABELS[pick.glidePath],
    found: mixRows.found,
    mix,
    mixIssue: mixIssueOf(mix, new Set(dbAssetClasses.map((c) => c.id))),
    dbAssetClasses,
    savedAssetOverrides,
    assetClasses,
    correlations,
    savedInflationOverrides,
    inflationRisk: resolveInflationRisk({ saved: savedInflationOverrides }),
    returnClampMin: clamp.returnClampMin,
    returnClampMax: clamp.returnClampMax,
    returnTable: tableRows.map((t) => ({
      age: t.age,
      rate: toNumber(t.rateOfReturn),
    })),
    rule: shippedGrowthRates(),
    notConfigured: simulationNotConfigured(
      { found: mixRows.found },
      assetClasses,
      mix,
      correlations,
    ),
    unreadable: pick.unreadable,
  };
}

/** The active Retirement Profile's growth model: the one Benchmarks and Investments read. */
export async function loadActiveGrowthModel(db: Db): Promise<GrowthModel> {
  return loadGrowthModel(db, await resolveRetirementProfileId(db));
}

/** The active Retirement Profile (id and name) and its glide path alone: its pick, name, mix,
 *  why the mix can't run and the note on a pick this version can't read. For a reader that
 *  needs no rates or class figures (Benchmarks' target). */
export async function loadActiveMix(db: Db) {
  const r = schema.retirementProfiles;
  const a = schema.assetClassParams;
  const [profileId, active] = await Promise.all([
    resolveRetirementProfileId(db),
    db.select({ id: a.id }).from(a).where(eq(a.isActive, true)),
  ]);
  const profile =
    profileId === null
      ? undefined
      : await db.select().from(r).where(eq(r.id, profileId)).then(firstRow);
  const { glidePath, pickNote } = readPick(profile);
  const mixRows = await loadPickMix(db, glidePath, profile?.id ?? null);
  const mix = glidePathFromRows(mixRows.rows);
  return {
    profile: profile ? { id: profile.id, name: profile.name } : null,
    glidePath,
    label: SIMULATION_PRESET_LABELS[glidePath],
    mix,
    mixIssue: mixIssueOf(mix, new Set(active.map((c) => c.id))),
    pickNote,
  };
}

/**
 * The mix's median compounding rate for each plan age, on `classes` (the model's, or a run's
 * with changes on top); null when the mix can't be used.
 */
export function mixGrowthRates(
  model: GrowthModel,
  plan: PlanAges,
  classes: readonly AssetClass[] = model.assetClasses,
): { label: string; rate: number }[] | null {
  if (
    simulationNotConfigured(
      { found: model.found },
      classes,
      model.mix,
      model.correlations,
    )
  )
    return null;
  return medianReturnRates(plan, model.mix, classes, model.correlations);
}

/** Where the fixed rates come from: the typed table, or the rule while the table is empty. */
export const growthRateSource = (model: GrowthModel): GrowthRateSource =>
  model.returnTable.length > 0 ? "table" : "rule";

/** The fixed rates' breakpoints for this plan: the typed table, or the shipped rule's line
 *  sliding to the plan's retirement age. */
export const fixedRateLine = (model: GrowthModel, plan: PlanYears) =>
  growthRateSource(model) === "table"
    ? model.returnTable
    : ruleLine(model.rule, planRetirementAge(plan));

/** The line's row in effect at today's age: the highest age at or below it. */
const lineFloor = (line: readonly ReturnBand[], plan: PlanAges) =>
  line.filter((r) => r.age <= plan.currentAge).sort((a, b) => b.age - a.age)[0];

/** The growth rates the plan runs at: the fixed rates' rows from today's age (with the floor
 *  row), or the mix's median rate for each age. Null: the mix has no rate. */
export function planGrowthRates(
  model: GrowthModel,
  plan: PlanYears,
): { label: string; rate: number }[] | null {
  if (model.growth === "mix") return mixGrowthRates(model, plan);
  const line = fixedRateLine(model, plan);
  const floor = lineFloor(line, plan);
  return line
    .filter((r) => r.age >= plan.currentAge || r.age === floor?.age)
    .map((r) => ({ label: `Age ${r.age}`, rate: r.rate }));
}

/** Whether the growth choice has a rate at today's age: a fixed-rate row at or below it, or a
 *  usable mix. Without one a projection can't run. */
export function hasGrowthRate(model: GrowthModel, plan: PlanYears): boolean {
  return model.growth === "mix"
    ? mixGrowthRates(model, plan) !== null
    : lineFloor(fixedRateLine(model, plan), plan) !== undefined;
}

/** Why a projection can't run, by the growth that has no rate today. */
const NO_GROWTH_RATE: Record<GrowthChoice, ProjectionNotConfigured> = {
  table: "no_return_rate",
  mix: "mix_not_set_up",
};

/** The plan's average growth rate in its working years (accumulationAverageRate), or why there
 *  is none when the projection couldn't run either (hasGrowthRate). The rates are the plan's
 *  (planGrowthRates): the typed table, or the rule's line to this retirement age. */
export function averageGrowthRate(
  model: GrowthModel,
  asOfDate: Date,
  currentAge: number,
  retirementAge: number,
): { rate: number } | { notConfigured: ProjectionNotConfigured } {
  const toAge = Math.max(currentAge, retirementAge);
  const year = (age: number) => asOfDate.getFullYear() + age - currentAge;
  const plan = {
    asOfDate,
    currentAge,
    projectionEndYear: year(toAge),
    retirementYear: year(retirementAge),
  };
  const rates = hasGrowthRate(model, plan)
    ? planGrowthRates(model, plan)
    : null;
  const rate =
    rates && accumulationAverageRate(rates, currentAge, retirementAge);
  return rate == null
    ? { notConfigured: NO_GROWTH_RATE[model.growth] }
    : { rate };
}

/** The plan's rates, and why the projection can't run when the choice has none today. */
export const planGrowth = (model: GrowthModel, plan: PlanYears) => ({
  rates: planGrowthRates(model, plan) ?? [],
  notConfigured: hasGrowthRate(model, plan)
    ? null
    : NO_GROWTH_RATE[model.growth],
});

/** The model as the growth-model screens read it (`profileGrowthModelSchema`'s `rates` and
 *  `mixIssue`). */
export function growthModelView(model: GrowthModel, plan: PlanYears) {
  return {
    mixIssue: model.mixIssue,
    rates: growthRatesView({
      growth: model.growth,
      rateSource: growthRateSource(model),
      table: fixedRateLine(model, plan),
      mixRates: mixGrowthRates(model, plan),
      currentAge: plan.currentAge,
    }),
  };
}

/** A typed table's first plan age above the shipped rule's line for this plan; null on the rule
 *  itself, and for growth from the glide path, which the rule doesn't describe. */
export function growthAboveShipped(
  model: GrowthModel,
  plan: PlanYears,
): GrowthAboveShipped | null {
  if (model.growth !== "table" || growthRateSource(model) === "rule")
    return null;
  const above = firstAgeAboveShipped(
    model.returnTable,
    ruleLine(model.rule, planRetirementAge(plan)),
    plan.currentAge,
    planEndAge(plan),
  );
  return above && { ...above, sourceName: shippedGrowthRates().sourceName };
}
