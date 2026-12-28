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

/** The shipped rule's rates, as a sentence names them: they start from Money Guy's figures, but
 *  the slide to the plan's retirement age is Ledgr's. */
export const MONEY_GUY_BASED_RATES = "yearly rates based on Money Guy's";

/** What the Money Guy pick grows at, as every glide-path tip says it. */
export const MONEY_GUY_PICK_SENTENCE = `${SIMULATION_PRESET_LABELS.moneyGuy} grows at ${MONEY_GUY_BASED_RATES}, with ${SIMULATION_PRESET_LABELS[GLIDE_PATH_PICKS.moneyGuy.mixFrom]}'s swings.`;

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

/** A pick's name as a mix: "<name> mix", or the name alone for a pick with no mix of its own.
 *  The Simulation bar and Strategy Comparison say it. */
export const glidePathMixName = (name: string, key: SimulationPresetKey) =>
  pickHasNoMixOfItsOwn(key) ? name : `${name} mix`;

/** Strategy Comparison's note on what its Success and stability columns run on. */
export const strategyRunNote = (name: string, key: SimulationPresetKey) =>
  pickHasNoMixOfItsOwn(key)
    ? `Success and stability use ${name}, as the Simulation does.`
    : `Success and stability use the ${glidePathMixName(name, key)}, the one the Simulation runs on.`;
