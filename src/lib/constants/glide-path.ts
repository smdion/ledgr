import {
  SIMULATION_PRESET_KEYS,
  SYSTEM_MIXES,
  type SimulationPresetKey,
} from "@/lib/constants";

/** A Retirement Profile's glide path picks (stored `retirement_profiles.glide_path`): the
 *  same closed set as the Simulation presets, under the word the model uses. */
export const GLIDE_PATH_KEYS = SIMULATION_PRESET_KEYS;
export type GlidePathKey = SimulationPresetKey;

/** The system glide paths (More stocks, Balanced, Fewer stocks): the picks that hold a mix of
 *  their own, edited in Settings. */
export const SYSTEM_GLIDE_PATH_KEYS = SYSTEM_MIXES;
export type SystemGlidePathKey = (typeof SYSTEM_GLIDE_PATH_KEYS)[number];
