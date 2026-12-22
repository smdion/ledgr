/** The active Retirement Profile's growth readers for Investments: its plan's retirement age and
 *  inflation rate, its growth model, and its glide path alone. */
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import type { Db } from "@/lib/db";
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import type { Reads } from "@/server/data/request-scope";
import { loadActiveRetirementProfile } from "@/server/data/active-retirement-profile";
import { listAppSettings } from "@/server/data/settings";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import {
  loadGrowthModel,
  loadPickMix,
  readPick,
  type GrowthModel,
} from "./growth-model";

/** The active Retirement Profile and the plan's retirement age and inflation rate under it (null
 *  with no profile or no plan). */
async function activeProfilePlan(db: Db, asOf: Date, reads: Reads) {
  const profile = await loadActiveRetirementProfile(reads);
  const plan = profile && (await profilePlanAges(db, asOf, profile.id, reads));
  return {
    profile,
    retirementAge: plan && planWithdrawalsStartAge(plan),
    inflationRate: plan ? plan.inflationRate : null,
  };
}

/** The active Retirement Profile's growth model and its plan's own inflation rate (null with no
 *  plan): the ones Investments reads. */
export async function loadActiveGrowthModel(
  db: Db,
  asOf: Date,
  reads: Reads,
): Promise<GrowthModel & { inflationRate: number | null }> {
  const { profile, retirementAge, inflationRate } = await activeProfilePlan(
    db,
    asOf,
    reads,
  );
  const model = await loadGrowthModel(db, profile?.id ?? null, retirementAge, {
    allAppSettings: await reads.load(listAppSettings),
  });
  return { ...model, inflationRate };
}

/** The active Retirement Profile (id and name) and its glide path alone, for Benchmarks' target:
 *  its pick, name, mix and source, why the mix can't run, a pick this version can't read, and the
 *  plan's retirement age and inflation rate. */
export async function loadActiveMix(
  db: Db,
  asOf: Date,
  reads: Reads,
  activeClasses: readonly { id: number; name: string }[],
) {
  const { profile, retirementAge, inflationRate } = await activeProfilePlan(
    db,
    asOf,
    reads,
  );
  const { glidePath, pickNote } = readPick(profile ?? undefined);
  const { mix, mixIssue, source } = await loadPickMix(
    db,
    glidePath,
    profile?.id ?? null,
    retirementAge,
    activeClasses,
  );
  return {
    profile: profile && { id: profile.id, name: profile.name },
    glidePath,
    label: SIMULATION_PRESET_LABELS[glidePath],
    mix,
    mixIssue,
    source,
    pickNote,
    retirementAge,
    inflationRate,
  };
}
