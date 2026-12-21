/** The three built-in glide paths (More stocks, Balanced, Fewer stocks) as the household holds them:
 *  the published mix for the plan's retirement age, or the household's own version, whose rows
 *  (by age, the same for every plan) take its place. */
import { eq } from "drizzle-orm";
import type { SystemGlidePathKey } from "@/lib/constants/glide-path";
import type { DbOrTx } from "@/lib/db";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import * as schema from "@/lib/db/schema";
import {
  planWithdrawalsStartAge,
  type PlanYears,
} from "@/lib/pure/household/household-timeline";
import { mixIssueOf, type MixIssue } from "@/lib/pure/simulation/growth-model";
import type { MixSource } from "@/lib/config/published-mix";
import {
  ASSUMED_RETIREMENT_AGE,
  builtInMixOf,
  limitedAges,
  publishedMix,
} from "@/lib/pure/simulation/published-mix";
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";

/** The built-in mixes as published, read from the shipped file once per process. */
export const publishedMixes = () => readSimulationPresetsFile().built_in_mixes;

export type LoadedMix = {
  /** False when the built-in's row is missing, so it can't be read. */
  found: boolean;
  mix: GlidePathEntry[];
  mixIssue: MixIssue;
  /** Where the mix comes from; null for the household's own numbers. */
  source: MixSource | null;
};

/** The mix a built-in holds as published, each age listing every active class, and the classes it
 *  needs that are gone or turned off (which its `mixIssue` says). `retirementAge` null (no plan)
 *  reads the age the documents assume. */
export function publishedRows(
  key: SystemGlidePathKey,
  retirementAge: number | null,
  activeClasses: readonly { id: number; name: string }[],
): { mix: GlidePathEntry[]; missing: string[]; mixIssue: MixIssue } {
  const named = publishedMix(
    publishedMixes(),
    key,
    retirementAge ?? ASSUMED_RETIREMENT_AGE,
  );
  const held = new Set(activeClasses.map((c) => c.name));
  const needed = named.flatMap((row) =>
    Object.entries(row.shares).flatMap(([name, s]) => (s > 0 ? [name] : [])),
  );
  const missing = [...new Set(needed)].filter((name) => !held.has(name));
  return {
    mix: named.map(({ age, shares }) => ({
      age,
      allocations: Object.fromEntries(
        activeClasses.map(({ id, name }) => {
          const share = shares[name];
          return [id, share === undefined ? 0 : share];
        }),
      ),
    })),
    missing,
    mixIssue: missing.length > 0 ? "gone_class" : "none",
  };
}

/** The ages from today on (every age, with no plan) at which a published built-in holds its limit's
 *  stocks and not its own rule's (Fewer stocks, held at or under Balanced); null: never. */
export const publishedLimit = (
  key: SystemGlidePathKey,
  plan: PlanYears | null,
) =>
  plan
    ? limitedAges(
        publishedMixes(),
        key,
        planWithdrawalsStartAge(plan),
        plan.currentAge,
      )
    : limitedAges(publishedMixes(), key, ASSUMED_RETIREMENT_AGE, 0);

/** The household's own rows for a built-in, or none while it holds the published mix; `found` is
 *  false when the built-in's row is missing. */
export async function ownVersionRows(db: DbOrTx, key: SystemGlidePathKey) {
  const p = schema.simulationPresets;
  const g = schema.simulationPresetGlidePaths;
  const rows = await db
    .select({ presetId: p.id, own: g })
    .from(p)
    .leftJoin(g, eq(g.presetId, p.id))
    .where(eq(p.key, key));
  return {
    found: rows.length > 0,
    mix: glidePathFromRows(rows.flatMap((r) => (r.own ? [r.own] : []))),
  };
}

/** A built-in as this household runs it, for a plan retiring at `retirementAge` (null: no plan). */
export async function loadBuiltInMix(
  db: DbOrTx,
  key: SystemGlidePathKey,
  retirementAge: number | null,
  activeClasses: readonly { id: number; name: string }[],
): Promise<LoadedMix> {
  const { found, mix: own } = await ownVersionRows(db, key);
  if (!found || own.length > 0) {
    const active = new Set(activeClasses.map((c) => c.id));
    return { found, mix: own, mixIssue: mixIssueOf(own, active), source: null };
  }
  const { mix, mixIssue } = publishedRows(key, retirementAge, activeClasses);
  const { source } = builtInMixOf(publishedMixes(), key);
  return { found, mix, mixIssue, source };
}
