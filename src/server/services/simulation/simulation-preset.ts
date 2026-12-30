/**
 * A growth model as the preset-shaped readers take it. A glide path is only a mix; no market
 * tweak belongs to it.
 */
import type { GlidePathEntry } from "@/lib/pure/simulation/random";
import type { SimulationPresetKey } from "@/lib/constants";
import { growthChoiceOf, type GrowthModel } from "./growth-model";

export type SimulationPreset = {
  key: SimulationPresetKey;
  isCustom: boolean;
  /** Custom always; a system glide path only while its row exists. */
  found: boolean;
  label: string;
  glidePath: GlidePathEntry[];
};

/** A growth model with a choice made, as the preset-shaped readers take it. */
export const presetOf = (model: GrowthModel): SimulationPreset => {
  const key = growthChoiceOf(model);
  return {
    key,
    isCustom: key === "custom",
    found: model.found,
    label: model.label,
    glidePath: model.mix,
  };
};
