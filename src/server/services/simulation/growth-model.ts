/** A Retirement Profile's growth model: its one growth choice (a system mix, its own Custom rows,
 *  Money Guy's rate or the household's typed rates by age), which the plan grows at and the
 *  Simulation's returns swing around; its asset classes at its return source; and the household-wide
 *  spread and clamp. */
import { asc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/glide-path-names";
import { NO_GROWTH_CHOICE_LABEL } from "@/lib/config/display-labels/growth-choice";
import { GLIDE_PATH_PICKS, isOwnRatePick } from "@/lib/config/glide-path-picks";
import { GLIDE_PATH_KEYS, type GlidePathKey } from "@/lib/constants/glide-path";
import type { ReturnSource } from "@/lib/constants/return-source";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import * as stored from "@/server/data/asset-class-correlations";
import {
  planEndAge,
  type PlanAges,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import {
  compoundedMonthly,
  publishedRateAtAge,
} from "@/lib/pure/simulation/growth-rule";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import { simulationNotConfigured } from "@/lib/pure/simulation/monte-carlo";
import type { SimulationNotConfigured } from "@/lib/pure/simulation/not-configured";
import { resolveInflationRisk } from "@/lib/pure/simulation/inflation-risk";
import { mixIssueOf, type MixIssue } from "@/lib/pure/simulation/growth-model";
import { mixRateLine } from "@/lib/pure/simulation/mix-rates";
import type { ReturnBand } from "@/lib/pure/simulation/return-rate-breakpoints";
import { typedRatesMissing } from "@/lib/pure/simulation/growth-edit";
import type { MixSource } from "@/lib/config/published-mix";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { loadBuiltInMix, type LoadedMix } from "./built-in-mix";
import {
  householdAssumptionsFrom,
  loadHouseholdAssumptions,
  type AssetClassOverride,
  type StoredAssetClass,
} from "./household-assumptions";
import { runAssetClasses } from "./run-asset-classes";

/** The app settings the request has already read (the engine payload's name), so the model reads
 *  its household assumptions from them and not again. */
export type GrowthReads = {
  allAppSettings: readonly { key: string; value: unknown }[];
};

const glidePathKey = z.enum(GLIDE_PATH_KEYS);

type AssetClass = {
  id: number;
  name: string;
  meanReturn: number;
  stdDev: number;
};

export type GrowthModel = {
  /** The profile read; null when none (a household with no profile). */
  profileId: number | null;
  /** The plan's retirement age, which a built-in mix follows; null with no plan. */
  retirementAge: number | null;
  /** The profile's one growth choice; null while the household hasn't answered. */
  growthChoice: GlidePathKey | null;
  /** The choice's name, by its key (SIMULATION_PRESET_LABELS); the name a row stores is not read. */
  label: string;
  /** Custom always; a system glide path only while its row exists. */
  found: boolean;
  /** The mix by age in effect; empty without a choice. */
  mix: GlidePathEntry[];
  mixIssue: MixIssue;
  /** The household's typed yearly rates by age, each from its age until the next; empty unless the
   *  choice grows at them. */
  typedRates: ReturnBand[];
  /** Where a built-in's published mix comes from; null for the household's own numbers. */
  source: MixSource | null;
  /** The profile's return source; a stored value this version doesn't know reads as history. */
  returnSource: ReturnSource;
  /** Where the run's shipped classes come from: the profile's source, or history under a choice
   *  that grows at rates of its own. */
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
  /** Why the Simulation can't run on this choice and these classes, or null when it can. */
  notConfigured: SimulationNotConfigured | null;
  /** Stored values this version couldn't read, each reading as its default. */
  unreadable: string[];
};

/** Reads the profile's growth choice as the code knows it: null until it is answered, or when the
 *  stored key is unknown. A household with no profile reads as Balanced. */
export function readGrowthChoice(
  profile: { growthChoice: string | null } | undefined,
): { growthChoice: GlidePathKey | null; choiceNote: string | null } {
  if (!profile)
    return { growthChoice: DEFAULT_SIMULATION.preset, choiceNote: null };
  if (profile.growthChoice === null)
    return { growthChoice: null, choiceNote: null };
  const read = glidePathKey.safeParse(profile.growthChoice);
  return read.success
    ? { growthChoice: read.data, choiceNote: null }
    : {
        growthChoice: null,
        choiceNote: `This profile's growth choice "${profile.growthChoice}" is not one this version knows. Choose one again.`,
      };
}

/** The choice of a model that can run: every runner stops on `no_growth_choice` first. */
export function growthChoiceOf(
  model: Pick<GrowthModel, "growthChoice">,
): GlidePathKey {
  if (model.growthChoice === null)
    throw new Error("A growth model with no growth choice was run");
  return model.growthChoice;
}

/** Whether the choice grows at rates of its own (Money Guy's, or the typed ones), not at its mix's
 *  returns. */
export const growsAtOwnRates = (choice: GlidePathKey | null) =>
  choice !== null && isOwnRatePick(choice);

/** The household's one set of typed growth rates, by age, as stored. */
export function listTypedRates(db: DbOrTx) {
  const t = schema.returnRateTable;
  return db
    .select({ age: t.age, rate: t.rateOfReturn })
    .from(t)
    .orderBy(asc(t.age));
}

async function loadTypedRates(db: Db, choice: GlidePathKey | null) {
  if (choice === null || GLIDE_PATH_PICKS[choice].growsAt !== "typed")
    return [];
  const rows = await listTypedRates(db);
  return rows.map((r) => ({ age: r.age, rate: Number(r.rate) }));
}

/** Why the Simulation can't run on a choice: it isn't made, its rates aren't typed, or its mix and
 *  classes can't be drawn from. */
function choiceNotConfigured(
  choice: GlidePathKey | null,
  typedRates: readonly ReturnBand[],
  ...drawn: Parameters<typeof simulationNotConfigured>
): SimulationNotConfigured | null {
  if (choice === null) return "no_growth_choice";
  if (GLIDE_PATH_PICKS[choice].growsAt === "typed" && typedRates.length === 0)
    return "no_typed_rates";
  return simulationNotConfigured(...drawn);
}

async function loadCustomMix(db: Db, profileId: number | null) {
  if (profileId === null) return [];
  const c = schema.retirementProfileGlidePaths;
  return db.select().from(c).where(eq(c.profileId, profileId));
}

/** The mix a choice holds: a built-in's for this plan, the profile's own Custom rows, or none
 *  while there is no choice. */
export async function loadChoiceMix(
  db: Db,
  key: GlidePathKey | null,
  profileId: number | null,
  retirementAge: number | null,
  activeClasses: readonly { id: number; name: string }[],
): Promise<LoadedMix> {
  if (key === null)
    return { found: true, mix: [], mixIssue: "no_choice", source: null };
  const { mixFrom } = GLIDE_PATH_PICKS[key];
  if (mixFrom !== "profile")
    return loadBuiltInMix(db, mixFrom, retirementAge, activeClasses);
  const mix = glidePathFromRows(await loadCustomMix(db, profileId));
  const active = new Set(activeClasses.map((c) => c.id));
  return { found: true, mix, mixIssue: mixIssueOf(mix, active), source: null };
}

/** Everything a reader needs of one profile's growth; no such profile reads as Balanced.
 *  `retirementAge` is the plan's (null: no plan), which a built-in follows. `previewKey` is read in
 *  place of the profile's choice (a test of one by its key). */
export async function loadGrowthModel(
  db: Db,
  profileId: number | null,
  retirementAge: number | null,
  reads?: GrowthReads,
  previewKey?: GlidePathKey,
): Promise<GrowthModel> {
  const r = schema.retirementProfiles;
  const [profile, activeClasses, sourcedCorrelations, assumptions] =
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
    ]);
  const { savedAssetOverrides, savedInflationOverrides, clamp } = assumptions;
  const { growthChoice, choiceNote } = previewKey
    ? { growthChoice: previewKey, choiceNote: null }
    : readGrowthChoice(profile);
  const [{ found, mix, mixIssue, source }, typedRates] = await Promise.all([
    loadChoiceMix(
      db,
      growthChoice,
      profile?.id ?? null,
      retirementAge,
      activeClasses,
    ),
    loadTypedRates(db, growthChoice),
  ]);
  const correlations = stored.enginePairs(sourcedCorrelations);
  const {
    returnSource,
    sourceNote,
    classesFrom,
    dbAssetClasses,
    assetClasses,
  } = runAssetClasses({
    profile,
    ownRates: growsAtOwnRates(growthChoice),
    activeClasses,
    savedAssetOverrides,
  });
  return {
    profileId: profile?.id ?? null,
    retirementAge,
    growthChoice,
    label:
      growthChoice === null
        ? NO_GROWTH_CHOICE_LABEL
        : SIMULATION_PRESET_LABELS[growthChoice],
    found,
    mix,
    mixIssue,
    typedRates,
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
    notConfigured: choiceNotConfigured(
      growthChoice,
      typedRates,
      { found },
      assetClasses,
      mix,
      correlations,
    ),
    unreadable: [
      ...(choiceNote === null ? [] : [choiceNote]),
      ...(sourceNote === null ? [] : [sourceNote]),
    ],
  };
}

/** The profile's return source, and why its growth doesn't take it: the choice, when it grows at
 *  rates of its own; null while it does. */
export const returnsOf = ({
  returnSource,
  growthChoice,
}: GrowthModel): ProfileGrowthModel["returns"] => ({
  source: returnSource,
  unusedBecause:
    growthChoice !== null && isOwnRatePick(growthChoice) ? growthChoice : null,
});

/** The rates a choice with rates of its own grows at: the typed ones, each from its age, or Money
 *  Guy's one rate for a household at `currentAge` today, the same at every age. */
export const ownRateLine = (
  model: GrowthModel,
  currentAge: number,
): ReturnBand[] =>
  model.growthChoice === "typedRates"
    ? model.typedRates
    : [
        {
          age: 0,
          rate: compoundedMonthly(
            publishedRateAtAge(shippedGrowthRates(), currentAge),
          ),
        },
      ];

/** The rates the profile's choice grows at, by age to the plan's end, or why there are none. A mix
 *  that can't be used stops the plan as it stops the Simulation; under a choice with rates of its own
 *  the mix sets only the swings, so the plan still runs once today's age has a rate. */
export function growthLine(
  model: GrowthModel,
  plan: PlanYears,
  inflationRate: number,
): { line: ReturnBand[]; notConfigured: SimulationNotConfigured | null } {
  if (growsAtOwnRates(model.growthChoice)) {
    const own = ownRateLine(model, plan.currentAge);
    const ages = own.map((r) => r.age);
    return typedRatesMissing(ages, plan.currentAge) === null
      ? { line: own, notConfigured: null }
      : { line: [], notConfigured: "no_typed_rates" };
  }
  if (model.notConfigured)
    return { line: [], notConfigured: model.notConfigured };
  const line = mixRateLine({
    assetClasses: model.assetClasses,
    correlations: model.correlations,
    glidePath: model.mix,
    inflationRate,
    toAge: planEndAge(plan),
  });
  return { line, notConfigured: null };
}

/** A line as the engine takes it: its rows from today's age, with the row in effect today. */
export function ratesOnLine(
  line: readonly ReturnBand[],
  plan: PlanAges,
): { label: string; rate: number }[] {
  const inEffect = Math.max(
    ...line.map((r) => r.age).filter((age) => age <= plan.currentAge),
  );
  return line
    .filter((r) => r.age >= inEffect)
    .map((r) => ({ label: `Age ${r.age}`, rate: r.rate }));
}

/** The yearly rates the plan grows at, and why it can't run when there are none. */
export function planGrowth(
  model: GrowthModel,
  plan: PlanYears,
  inflationRate: number,
) {
  const { line, notConfigured } = growthLine(model, plan, inflationRate);
  return { rates: ratesOnLine(line, plan), notConfigured };
}
