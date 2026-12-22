/** A Retirement Profile's growth model: its glide path (a system one or its own Custom rows),
 *  which the Simulation draws from; the growth rate table, which the Fixed-return plan grows at;
 *  and the household-wide asset-class figures, spread, clamp and centring switch. */
import { asc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import { GLIDE_PATH_KEYS, type GlidePathKey } from "@/lib/constants/glide-path";
import {
  RETURN_SOURCES,
  type ReturnSource,
} from "@/lib/constants/return-source";
import { classesAtReturnSource } from "@/lib/pure/simulation/return-source";
import type {
  GrowthRateSource,
  SimulationGrowth,
} from "@/lib/constants/growth-choice";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import * as stored from "@/server/data/asset-class-correlations";
import {
  planEndAge,
  planWithdrawalsStartAge,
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
import type { MixSource } from "@/lib/config/published-mix";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { toNumber } from "@/lib/utils/numbers";
import { loadBuiltInMix, type LoadedMix } from "./built-in-mix";
import {
  applyAssetClassOverrides,
  householdAssumptionsFrom,
  loadHouseholdAssumptions,
  storedAssetClass,
  type AssetClassOverride,
  type StoredAssetClass,
} from "./household-assumptions";

/** The app settings the request has already read (the engine payload's name), so the model reads
 *  its household assumptions from them and not again. */
export type GrowthReads = {
  allAppSettings: readonly { key: string; value: unknown }[];
};

const glidePathKey = z.enum(GLIDE_PATH_KEYS);
const returnSourceKey = z.enum(RETURN_SOURCES);

type AssetClass = {
  id: number;
  name: string;
  meanReturn: number;
  stdDev: number;
};

/** What the Fixed-return plan grows at. */
type FixedRates = {
  /** The household's return % table, by age; empty: the shipped rule applies. */
  returnTable: { age: number; rate: number }[];
  rule: GrowthRule;
};

export type GrowthModel = FixedRates & {
  /** The profile read; null when none (a household with no profile). */
  profileId: number | null;
  /** The plan's retirement age, which a built-in mix follows; null with no plan. */
  retirementAge: number | null;
  /** The pick: a stored key this version doesn't know reads as `default`. */
  glidePath: GlidePathKey;
  /** The Simulation's trials centre on the growth rate table (a household setting, off by
   *  default); off, they draw from the mix's own returns. */
  centreOnRateTable: boolean;
  /** The pick's name, by its key (SIMULATION_PRESET_LABELS); the name a row stores is not read. */
  label: string;
  /** Custom always; a system glide path only while its row exists. */
  found: boolean;
  /** The mix by age in effect. */
  mix: GlidePathEntry[];
  mixIssue: MixIssue;
  /** Where a built-in's published mix comes from; null for the household's own numbers. */
  source: MixSource | null;
  /** The profile's return source; a stored value this version doesn't know reads as history. */
  returnSource: ReturnSource;
  /** Where the run's shipped classes come from: the profile's source while the run grows at the
   *  mix's own returns (simulationGrowth), else history. */
  classesFrom: ReturnSource;
  /** Active asset classes as stored, at `classesFrom`. */
  dbAssetClasses: StoredAssetClass[];
  savedAssetOverrides: AssetClassOverride[];
  /** Active asset classes as the engine draws them, the household's saved changes on top. */
  assetClasses: AssetClass[];
  correlations: { classAId: number; classBId: number; correlation: number }[];
  /** The same pairs with where each value comes from, for the screen. */
  sourcedCorrelations: stored.SourcedCorrelation[];
  savedInflationOverrides: { stdDev?: number } | null;
  /** The saved inflation spread, else 1.2%. */
  inflationRisk: { stdDev: number };
  returnClampMin: number;
  returnClampMax: number;
  /** Why the Simulation can't run on this mix and these classes, or null when it can. */
  notConfigured: SimulationNotConfigured | null;
  /** Stored values this version couldn't read, each reading as its default. */
  unreadable: string[];
};

/** Reads the profile's pick as the code knows it. */
export function readPick(profile: { glidePath: string } | undefined) {
  const stored = profile?.glidePath;
  const pick = glidePathKey.safeParse(stored);
  const pickNote =
    profile && !pick.success
      ? `This profile's glide path "${stored}" is not one this version knows, so it uses ${SIMULATION_PRESET_LABELS[DEFAULT_SIMULATION.preset]}.`
      : null;
  return {
    glidePath: pick.data ?? DEFAULT_SIMULATION.preset,
    pickNote,
  };
}

/** Reads the profile's return source as the code knows it. */
function readReturnSource(profile: { returnSource: string } | undefined) {
  const read = returnSourceKey.safeParse(profile?.returnSource ?? "history");
  return {
    returnSource: read.data ?? "history",
    sourceNote: read.success
      ? null
      : `This profile's returns "${profile?.returnSource}" are not a choice this version knows, so it uses market history.`,
  };
}

async function loadCustomMix(db: Db, profileId: number | null) {
  if (profileId === null) return [];
  const c = schema.retirementProfileGlidePaths;
  return db.select().from(c).where(eq(c.profileId, profileId));
}

/** The mix a pick draws from: a built-in's for this plan, or the profile's own Custom rows. */
export async function loadPickMix(
  db: Db,
  key: GlidePathKey,
  profileId: number | null,
  retirementAge: number | null,
  activeClasses: readonly { id: number; name: string }[],
): Promise<LoadedMix> {
  const { mixFrom } = GLIDE_PATH_PICKS[key];
  if (mixFrom !== "profile")
    return loadBuiltInMix(db, mixFrom, retirementAge, activeClasses);
  const mix = glidePathFromRows(await loadCustomMix(db, profileId));
  const active = new Set(activeClasses.map((c) => c.id));
  return { found: true, mix, mixIssue: mixIssueOf(mix, active), source: null };
}

/** The household's return % table, by age, and the shipped rule it stands in for. */
async function loadFixedRates(db: Db): Promise<FixedRates> {
  const t = schema.returnRateTable;
  const rows = await db.select().from(t).orderBy(asc(t.age));
  return {
    returnTable: rows.map((r) => ({
      age: r.age,
      rate: toNumber(r.rateOfReturn),
    })),
    rule: shippedGrowthRates(),
  };
}

/** Everything a reader needs of one profile's glide path and growth; no such profile reads as the
 *  default glide path. `retirementAge` is the plan's (null: no plan), which a built-in follows.
 *  `previewKey` is read in place of the profile's pick (a test of one glide path by its key). */
export async function loadGrowthModel(
  db: Db,
  profileId: number | null,
  retirementAge: number | null,
  reads?: GrowthReads,
  previewKey?: GlidePathKey,
): Promise<GrowthModel> {
  const r = schema.retirementProfiles;
  const [profile, activeClasses, sourcedCorrelations, assumptions, fixedRates] =
    await Promise.all([
      profileId === null
        ? undefined
        : db.select().from(r).where(eq(r.id, profileId)).then(firstRow),
      db
        .select()
        .from(schema.assetClassParams)
        .where(eq(schema.assetClassParams.isActive, true))
        .orderBy(asc(schema.assetClassParams.sortOrder)),
      stored.listSourcedCorrelationPairs(db),
      reads
        ? householdAssumptionsFrom(reads.allAppSettings)
        : loadHouseholdAssumptions(db),
      loadFixedRates(db),
    ]);
  const {
    savedAssetOverrides,
    savedInflationOverrides,
    clamp,
    centreOnRateTable,
  } = assumptions;
  const pick = readPick(profile);
  if (previewKey) pick.glidePath = previewKey;
  const { found, mix, mixIssue, source } = await loadPickMix(
    db,
    pick.glidePath,
    profile?.id ?? null,
    retirementAge,
    activeClasses,
  );
  const correlations = stored.enginePairs(sourcedCorrelations);
  const { returnSource, sourceNote } = readReturnSource(profile);
  const growsAt = simulationGrowth({
    ...fixedRates,
    glidePath: pick.glidePath,
    centreOnRateTable,
  });
  const classesFrom = growsAt === "mix" ? returnSource : "history";
  const dbAssetClasses = classesAtReturnSource(
    activeClasses.map(storedAssetClass),
    classesFrom,
  );
  const assetClasses = applyAssetClassOverrides(
    dbAssetClasses,
    savedAssetOverrides,
  );
  return {
    ...fixedRates,
    profileId: profile?.id ?? null,
    retirementAge,
    glidePath: pick.glidePath,
    centreOnRateTable,
    label: SIMULATION_PRESET_LABELS[pick.glidePath],
    found,
    mix,
    mixIssue,
    source,
    returnSource,
    classesFrom,
    dbAssetClasses,
    savedAssetOverrides,
    assetClasses,
    correlations,
    sourcedCorrelations,
    savedInflationOverrides,
    inflationRisk: resolveInflationRisk({ saved: savedInflationOverrides }),
    returnClampMin: clamp.returnClampMin,
    returnClampMax: clamp.returnClampMax,
    notConfigured: simulationNotConfigured(
      { found },
      assetClasses,
      mix,
      correlations,
    ),
    unreadable: [
      ...(pick.pickNote === null ? [] : [pick.pickNote]),
      ...(sourceNote === null ? [] : [sourceNote]),
      ...assumptions.unreadable,
    ],
  };
}

/** Where the fixed rates come from: the typed table, or the rule while the table is empty. */
export const growthRateSource = (model: FixedRates): GrowthRateSource =>
  model.returnTable.length > 0 ? "table" : "rule";

/** What a typical run grows at: the pick's own line, else the fixed rates while the household's
 *  switch is on, else the mix's own returns. */
export const simulationGrowth = (
  model: FixedRates & Pick<GrowthModel, "glidePath" | "centreOnRateTable">,
): SimulationGrowth => {
  if (GLIDE_PATH_PICKS[model.glidePath].growsAt === "rule") return "rule";
  return model.centreOnRateTable ? growthRateSource(model) : "mix";
};

/** The fixed rates' breakpoints for this plan: the typed table, or the shipped rule's line
 *  sliding to the plan's retirement age. */
export const fixedRateLine = (model: FixedRates, plan: PlanYears) =>
  growthRateSource(model) === "table"
    ? model.returnTable
    : shippedRateLine(model, plan);

/** The shipped rule's breakpoints for this plan, whatever table the household typed. */
export const shippedRateLine = (model: FixedRates, plan: PlanYears) =>
  ruleLine(model.rule, planWithdrawalsStartAge(plan));

/** The line's row in effect at today's age: the highest age at or below it. */
const lineFloor = (line: readonly ReturnBand[], plan: PlanAges) =>
  line.filter((r) => r.age <= plan.currentAge).sort((a, b) => b.age - a.age)[0];

/** A line as the engine takes it: its rows from today's age, with the floor row. */
export function ratesOnLine(
  line: readonly ReturnBand[],
  plan: PlanAges,
): { label: string; rate: number }[] {
  const floor = lineFloor(line, plan);
  return line
    .filter((r) => r.age >= plan.currentAge || r.age === floor?.age)
    .map((r) => ({ label: `Age ${r.age}`, rate: r.rate }));
}

/** The growth rates the Fixed-return plan runs at. The mix never sets them; it sets only the
 *  Simulation's draws. */
export const planGrowthRates = (model: FixedRates, plan: PlanYears) =>
  ratesOnLine(fixedRateLine(model, plan), plan);

/** Whether the fixed rates have a row at or below today's age. Without one a projection can't
 *  run. */
export const hasGrowthRate = (model: FixedRates, plan: PlanYears) =>
  lineFloor(fixedRateLine(model, plan), plan) !== undefined;

/** Why a projection can't run: the fixed rates have no rate today. */
const NO_GROWTH_RATE: ProjectionNotConfigured = "no_return_rate";

/** The plan's average growth rate in its working years (accumulationAverageRate) from its fixed
 *  rates (planGrowthRates), never a glide path; or why there is none, when the projection couldn't
 *  run either (hasGrowthRate). */
export async function loadAverageGrowthRate(
  db: Db,
  asOfDate: Date,
  currentAge: number,
  retirementAge: number,
): Promise<{ rate: number } | { notConfigured: ProjectionNotConfigured }> {
  const model = await loadFixedRates(db);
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
  return rate == null ? { notConfigured: NO_GROWTH_RATE } : { rate };
}

/** The plan's rates, and why the projection can't run when the fixed rates have none today. */
export const planGrowth = (model: GrowthModel, plan: PlanYears) => ({
  rates: planGrowthRates(model, plan),
  notConfigured: hasGrowthRate(model, plan) ? null : NO_GROWTH_RATE,
});

/** The model as the growth-model screens read it (`profileGrowthModelSchema`'s `rates` and
 *  `mixIssue`). */
export function growthModelView(model: GrowthModel, plan: PlanYears) {
  return {
    mixIssue: model.mixIssue,
    rates: growthRatesView({
      rateSource: growthRateSource(model),
      table: fixedRateLine(model, plan),
    }),
  };
}

/** A typed table's first plan age above the shipped rule's line for this plan; null on the rule
 *  itself. */
export function growthAboveShipped(
  model: GrowthModel,
  plan: PlanYears,
): GrowthAboveShipped | null {
  if (growthRateSource(model) === "rule") return null;
  const above = firstAgeAboveShipped(
    model.returnTable,
    shippedRateLine(model, plan),
    plan.currentAge,
    planEndAge(plan),
  );
  return above && { ...above, sourceName: shippedGrowthRates().sourceName };
}
