/**
 * The household-wide Simulation assumptions every glide path shares (Q-GROWTH-MODEL): the
 * asset-class changes a household saved, the saved inflation spread and the saved clamp. A
 * glide path is only a mix; none of these varies by preset.
 */
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { SK_SIMULATION_CUSTOM_CLAMP_BOUNDS } from "@/lib/constants/settings-keys";
import {
  SIMULATION_RETURN_CLAMP_MAX,
  SIMULATION_RETURN_CLAMP_MIN,
} from "@/lib/constants";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { loadStoredSetting } from "@/lib/db/stored-setting";
import type { assetClassOverrideSchema } from "@/lib/db/shapes/asset-class-override";
import type { SavedInflationOverrides } from "@/lib/pure/simulation/inflation-risk";

const SK_SIMULATION_ASSET_CLASS_OVERRIDES = "mc_asset_class_overrides";
const SK_SIMULATION_INFLATION_OVERRIDES = "mc_inflation_overrides";

export type AssetClassOverride = z.infer<typeof assetClassOverrideSchema>;

/** The stored shapes, as `updateClampBounds` and `updateAssetClassOverrides` write them. */
const clampBounds = z.looseObject({
  returnClampMin: z.number(),
  returnClampMax: z.number(),
});
const savedInflation = z.looseObject({ stdDev: z.number() });
const assetClassOverrides: z.ZodType<AssetClassOverride[]> = z.array(
  z.looseObject({
    id: z.number(),
    meanReturn: z.number().optional(),
    stdDev: z.number().optional(),
  }),
);

/** The household's saved asset-class changes; `[]` when none. */
export async function loadSavedAssetOverrides(
  db: Db,
): Promise<AssetClassOverride[]> {
  return (
    (await loadStoredSetting(
      db,
      SK_SIMULATION_ASSET_CLASS_OVERRIDES,
      assetClassOverrides,
    )) ?? []
  );
}

/** The saved inflation spread (null when none is saved). */
export async function loadSavedInflationOverrides(
  db: Db,
): Promise<SavedInflationOverrides> {
  const row = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, SK_SIMULATION_INFLATION_OVERRIDES))
    .then((r) => r[0] ?? null);
  const saved = savedInflation.safeParse(row?.value);
  return saved.success ? { stdDev: saved.data.stdDev } : null;
}

/** The household's return clamp: the saved bounds, else −50% / +100%. */
export async function loadClampBounds(
  db: Db,
): Promise<{ returnClampMin: number; returnClampMax: number }> {
  const saved = await loadStoredSetting(
    db,
    SK_SIMULATION_CUSTOM_CLAMP_BOUNDS,
    clampBounds,
  );
  return {
    returnClampMin: saved?.returnClampMin ?? SIMULATION_RETURN_CLAMP_MIN,
    returnClampMax: saved?.returnClampMax ?? SIMULATION_RETURN_CLAMP_MAX,
  };
}

/** A class's return and spread with the household's saved changes, then the run's, on top. */
export function applyAssetClassOverrides<
  T extends { id: number; name: string; meanReturn: number; stdDev: number },
>(
  base: readonly T[],
  saved: readonly AssetClassOverride[],
  run: readonly AssetClassOverride[] = [],
) {
  const byId = new Map(saved.map((o) => [o.id, o]));
  for (const o of run) byId.set(o.id, o);
  return base.map((ac) => {
    const own = byId.get(ac.id);
    return {
      id: ac.id,
      name: ac.name,
      meanReturn: own?.meanReturn ?? ac.meanReturn,
      stdDev: own?.stdDev ?? ac.stdDev,
    };
  });
}
