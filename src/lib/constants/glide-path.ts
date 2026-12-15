import {
  SIMULATION_PRESET_KEYS,
  type SimulationPresetKey,
} from "@/lib/constants";

/** A Retirement Profile's glide path picks (stored `retirement_profiles.glide_path`): the
 *  same closed set as the Simulation presets, under the word the model uses. */
export const GLIDE_PATH_KEYS = SIMULATION_PRESET_KEYS;
export type GlidePathKey = SimulationPresetKey;
