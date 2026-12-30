// The Profile settings band's Growth choice and Returns chips, apart from the Simulation panel's rows so
// the Profiles page doesn't bundle the panel.
import type { SimulationPresetKey } from "@/lib/constants";
import type { ReturnSource } from "@/lib/constants/return-source";
import {
  HISTORY_FIRST_YEAR,
  HISTORY_LAST_YEAR,
} from "@/lib/config/class-history";
import {
  OWN_RATE_PICKS_TEXT,
  SIMULATION_PRESET_LABELS,
  pickHasNoMixOfItsOwn,
} from "./glide-path-names";
import type { OwnRatePick } from "@/lib/config/glide-path-picks";
import { GROWTH_CHOICE_NAME } from "./growth-choice";

/** A mix's stock share at the household's age, 0–100 from the mix's data. */
export const stocksNowText = (stockPercent: number) =>
  `${Math.round(stockPercent)}% stocks now`;

/** A glide path's name with its stock share, e.g. "Balanced · 63% stocks now". A null share (no
 *  class mapped) gives the name alone, and so does a pick with no mix of its own (Money Guy). */
export const glidePathStocksText = (
  key: SimulationPresetKey,
  stockPercent: number | null,
) =>
  stockPercent === null || pickHasNoMixOfItsOwn(key)
    ? SIMULATION_PRESET_LABELS[key]
    : `${SIMULATION_PRESET_LABELS[key]} · ${stocksNowText(stockPercent)}`;

/** The choices whose rows are edited on the profile's growth card. */
export type EditedOnCard = "custom" | "typedRates";

/** The Profile settings band's Growth choice chip and the profile's card: its name, its tip and the
 *  links to the card. `setUp`: what the card asks for while a pick has no rows it can run on. */
export const GROWTH_CHIP_LABELS = {
  label: GROWTH_CHOICE_NAME,
  tip: `What this profile grows at. A mix splits your money among investments at each age. The plan grows at the rate a typical run of that mix compounds at, plus your plan's inflation, and the Simulation's returns swing around the same rate. ${OWN_RATE_PICKS_TEXT}`,
  edit: {
    custom: "Edit Custom glide path",
    typedRates: "Edit your rates by age",
  } satisfies Record<EditedOnCard, string>,
  openCard: "Open the growth choice on the profile",
  setUp: {
    custom:
      "This choice isn't made yet. Save this mix, and the profile grows at it.",
    typedRates:
      "This choice isn't made yet. Save a rate for the primary person's age today, and the profile grows at your rates.",
  } satisfies Record<EditedOnCard, string>,
  builtInEditedInSettings: "Built-in mixes are edited in Settings",
} as const;

/** The pick's rows are edited on the card, not in Settings and not published. */
export const isEditedOnCard = (
  key: SimulationPresetKey | null,
): key is EditedOnCard => key === "custom" || key === "typedRates";

/** The profile's Returns pick, beside its growth choice: where a mix takes each class's growth. */
export const RETURNS_PICK_LABELS = {
  returns: "Returns",
  tip: "Where a mix gets each asset class's growth and swings, above inflation, for the plan and the Simulation. Vanguard expects less from US stocks and more from international stocks, bonds and cash.",
  sources: {
    history: `Market history (${HISTORY_FIRST_YEAR}–${HISTORY_LAST_YEAR})`,
    forecast: "Vanguard's forecast",
  } satisfies Record<ReturnSource, string>,
  unusedBecause: {
    moneyGuy: "Not used: Money Guy grows at its own rates.",
    typedRates: "Not used: this profile grows at your rates by age.",
  } satisfies Record<OwnRatePick, string>,
  /** What the Simulation bar names instead while the run doesn't take the pick. */
  centredOn: {
    moneyGuy: "Centred on Money Guy's rates",
    typedRates: "Centred on your rates by age",
  } satisfies Record<OwnRatePick, string>,
} as const;
