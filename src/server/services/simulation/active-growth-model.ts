/** The active Retirement Profile's growth readers for Investments: its plan's retirement age and
 *  inflation rate, its growth model, and its glide path alone. */
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/glide-path-names";
import { NO_GROWTH_CHOICE_LABEL } from "@/lib/config/display-labels/growth-choice";
import type { Db } from "@/lib/db";
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import type { Reads } from "@/server/data/request-scope";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { listAppSettings } from "@/server/data/settings";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import { refuseStoredProblems } from "@/server/services/stored-values/refusal";
import { growthProblems } from "@/server/services/stored-values/retirement-problems";
import {
  growsAtOwnRates,
  loadChoiceMix,
  loadGrowthModel,
  readGrowthChoice,
  type GrowthModel,
} from "./growth-model";
import { householdAssumptionsFrom } from "./household-assumptions";
import { runAssetClasses } from "./run-asset-classes";

/** The active Retirement Profile and the plan's age today, retirement age and inflation rate under
 *  it (null with no profile or no plan); it stops on a saved growth choice Ledgr can't use. */
async function activeProfilePlan(db: Db, asOf: Date, reads: Reads) {
  const profile = await loadActiveRetirementProfile(reads);
  refuseStoredProblems(growthProblems(profile));
  const plan = profile && (await profilePlanAges(db, asOf, profile.id, reads));
  return {
    profile,
    currentAge: plan && plan.currentAge,
    retirementAge: plan && planWithdrawalsStartAge(plan),
    inflationRate: plan ? plan.inflationRate : null,
  };
}

/** The active Retirement Profile's growth model, and its plan's age today and own inflation rate
 *  (null with no plan): the ones Investments reads. */
export async function loadActiveGrowthModel(
  db: Db,
  asOf: Date,
  reads: Reads,
): Promise<
  GrowthModel & { currentAge: number | null; inflationRate: number | null }
> {
  const { profile, currentAge, retirementAge, inflationRate } =
    await activeProfilePlan(db, asOf, reads);
  const model = await loadGrowthModel(db, profile?.id ?? null, retirementAge, {
    allAppSettings: await reads.load(listAppSettings),
  });
  return { ...model, currentAge, inflationRate };
}

/** The active Retirement Profile (id and name) and its glide path alone, for Benchmarks' target:
 *  its growth choice, name, mix and source, why the mix can't run, the plan's retirement age and
 *  inflation rate, and the asset classes it grows at. */
export async function loadActiveMix(
  db: Db,
  asOf: Date,
  reads: Reads,
  activeClasses: Parameters<typeof runAssetClasses>[0]["activeClasses"],
) {
  const [{ profile, retirementAge, inflationRate }, settings] =
    await Promise.all([
      activeProfilePlan(db, asOf, reads),
      reads.load(listAppSettings),
    ]);
  const growthChoice = readGrowthChoice(profile ?? undefined);
  const { savedAssetOverrides } = householdAssumptionsFrom(settings);
  const { assetClasses } = runAssetClasses({
    profile: profile ?? undefined,
    ownRates: growsAtOwnRates(growthChoice),
    activeClasses,
    savedAssetOverrides,
  });
  const { mix, mixIssue, source } = await loadChoiceMix(
    db,
    growthChoice,
    profile?.id ?? null,
    retirementAge,
    activeClasses,
  );
  return {
    profile: profile && { id: profile.id, name: profile.name },
    growthChoice,
    label:
      growthChoice === null
        ? NO_GROWTH_CHOICE_LABEL
        : SIMULATION_PRESET_LABELS[growthChoice],
    mix,
    mixIssue,
    source,
    retirementAge,
    inflationRate,
    assetClasses,
  };
}
