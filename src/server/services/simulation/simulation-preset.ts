/**
 * What a glide path means for a reader that shows one by its key: its mix, with the
 * household-wide clamp. A glide path is only a mix; no market tweak belongs to it.
 */
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import type { SimulationPresetKey } from "@/lib/constants";
import type { Db } from "@/lib/db";
import { loadGrowthModel, type GrowthModel } from "./growth-model";

export type SimulationPreset = {
  key: SimulationPresetKey;
  isCustom: boolean;
  /** Custom always; a system glide path only while its row exists. */
  found: boolean;
  label: string;
  description: string | null;
  returnClampMin: number;
  returnClampMax: number;
  glidePath: GlidePathEntry[];
};

/** A growth model as the preset-shaped readers take it. */
export const presetOf = (model: GrowthModel): SimulationPreset => ({
  key: model.glidePath,
  isCustom: model.glidePath === "custom",
  found: model.found,
  label: model.label,
  description: model.description,
  returnClampMin: model.returnClampMin,
  returnClampMax: model.returnClampMax,
  glidePath: model.mix,
});

/** A system glide path by its key (Custom has no rows without a profile). */
export async function loadSimulationPreset(
  db: Db,
  key: SimulationPresetKey,
): Promise<SimulationPreset> {
  return presetOf(await loadGrowthModel(db, null, key));
}
