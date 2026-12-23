// The glide paths' names, apart from the retirement labels so Benchmarks doesn't bundle those.
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { SimulationPresetKey } from "@/lib/constants";

/** Each glide path's name, by its stored key: the three built-in ones say what they hold.
 *  Every surface reads these, never the name a preset's row stores. */
export const SIMULATION_PRESET_LABELS = {
  aggressive: "More stocks",
  default: "Balanced",
  conservative: "Fewer stocks",
  moneyGuy: "Money Guy",
  custom: "Custom",
} as const satisfies Record<SimulationPresetKey, string>;

/** A glide path by its name; a pick that takes another's mix names that one too. */
export const glidePathName = (key: SimulationPresetKey) => {
  const { mixFrom } = GLIDE_PATH_PICKS[key];
  const name = SIMULATION_PRESET_LABELS[key];
  return mixFrom === key || mixFrom === "profile"
    ? `${name} glide path`
    : `${name} (${SIMULATION_PRESET_LABELS[mixFrom]} glide path)`;
};

/** The pick grows at its own yearly rates (Money Guy's) and has no mix of its own to name or
 *  size, so a surface shows its name alone, no stock share and no "mix". */
export const pickHasNoMixOfItsOwn = (key: SimulationPresetKey) =>
  GLIDE_PATH_PICKS[key].growsAt === "rule";
