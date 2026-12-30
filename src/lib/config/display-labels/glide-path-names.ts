// The glide paths' names, apart from the retirement labels so Benchmarks doesn't bundle those.
import {
  GLIDE_PATH_PICKS,
  isOwnRatePick,
  type OwnRatePick,
} from "@/lib/config/glide-path-picks";
import type { SimulationPresetKey } from "@/lib/constants";
import { formatPercent } from "@/lib/utils/percent";
import GROWTH_RULE from "../../../../reference-data/return-rates.json";

/** Each glide path's name, by its stored key: the three built-in ones say what they hold.
 *  Every surface reads these, never the name a preset's row stores. */
export const SIMULATION_PRESET_LABELS = {
  aggressive: "More stocks",
  default: "Balanced",
  conservative: "Fewer stocks",
  moneyGuy: "Money Guy",
  custom: "Custom",
  typedRates: "Your rates by age",
} as const satisfies Record<SimulationPresetKey, string>;

/** The age Money Guy's published rates stop falling at, and the rate the plan grows at from it. */
export const MONEY_GUY_LAST_RATE = {
  age: GROWTH_RULE.endAge,
  rate: formatPercent(GROWTH_RULE.endRate, 1),
} as const;

/** Whose the change at that age is, wherever a text states it. */
export const MONEY_GUY_CHANGE_IS_LEDGRS = `The change at ${MONEY_GUY_LAST_RATE.age} is Ledgr's own step: Money Guy publishes one rate by the age you start, not a rate for each later year.`;

/** What each pick with rates of its own grows at, and whose swings it has. */
export const OWN_RATE_PICK_SENTENCES = {
  moneyGuy: `On ${SIMULATION_PRESET_LABELS.moneyGuy}, the plan grows at the rate Money Guy publishes for the primary person's age today, and at ${MONEY_GUY_LAST_RATE.rate} from the year they turn ${MONEY_GUY_LAST_RATE.age}, with ${SIMULATION_PRESET_LABELS[GLIDE_PATH_PICKS.moneyGuy.mixFrom]}'s swings. ${MONEY_GUY_CHANGE_IS_LEDGRS}`,
  typedRates: `On ${SIMULATION_PRESET_LABELS.typedRates}, the plan grows each year at the rate you typed for the primary person's age that year, with ${SIMULATION_PRESET_LABELS[GLIDE_PATH_PICKS.typedRates.mixFrom]}'s swings.`,
} as const satisfies Record<OwnRatePick, string>;

/** Both sentences, as every tip where growth is chosen says them. */
export const OWN_RATE_PICKS_TEXT = Object.values(OWN_RATE_PICK_SENTENCES).join(
  " ",
);

/** The pick grows at rates of its own and has no mix of its own to name or size, so a surface
 *  shows its name alone, no stock share and no "mix". */
export const pickHasNoMixOfItsOwn = isOwnRatePick;

/** A glide path by its name; a pick with no mix of its own is its name alone. */
export const glidePathName = (key: SimulationPresetKey) =>
  pickHasNoMixOfItsOwn(key)
    ? SIMULATION_PRESET_LABELS[key]
    : `${SIMULATION_PRESET_LABELS[key]} glide path`;

/** A pick's name as a mix: "<name> mix", or the name alone for a pick with no mix of its own.
 *  The Simulation bar and Strategy Comparison say it. */
export const glidePathMixName = (name: string, key: SimulationPresetKey) =>
  pickHasNoMixOfItsOwn(key) ? name : `${name} mix`;

/** Strategy Comparison's note on what its Success and stability columns run on. */
export const strategyRunNote = (name: string, key: SimulationPresetKey) =>
  pickHasNoMixOfItsOwn(key)
    ? `Success and stability use ${name}, as the Simulation does.`
    : `Success and stability use the ${glidePathMixName(name, key)}, the one the Simulation runs on.`;
