// The Profile settings band's Mix and Returns chips, apart from the Simulation panel's rows so
// the Profiles page doesn't bundle the panel.
import type { SimulationPresetKey } from "@/lib/constants";
import type { ReturnSource } from "@/lib/constants/return-source";
import {
  HISTORY_FIRST_YEAR,
  HISTORY_LAST_YEAR,
} from "@/lib/config/class-history";
import {
  MONEY_GUY_BASED_RATES,
  MONEY_GUY_PICK_SENTENCE,
  SIMULATION_PRESET_LABELS,
  pickHasNoMixOfItsOwn,
} from "./glide-path-names";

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

/** The Profile settings band's Mix chip: the profile's glide path with its stock share today,
 *  its tip and the link to Custom's rows. */
export const MIX_CHIP_LABELS = {
  mix: "Mix",
  tip: `Your glide path: how your money is split among investments at each age. The Simulation draws each year's returns from it. ${MONEY_GUY_PICK_SENTENCE} The Fixed-return plan grows at your Growth rates.`,
  editCustom: "Edit Custom glide path",
  builtInEditedInSettings: "Built-in mixes are edited in Settings",
} as const;

/** The profile's Returns pick, beside its Mix: where the Simulation takes each class's growth. */
export const RETURNS_PICK_LABELS = {
  returns: "Returns",
  /** The chip's tip, by the source picked. */
  tips: {
    history: `Where the Simulation gets each asset class's growth and swings, above inflation. Market history is Ledgr's figures from returns over ${HISTORY_FIRST_YEAR}–${HISTORY_LAST_YEAR}. The Fixed-return plan doesn't use this.`,
    forecast:
      "Where the Simulation gets each asset class's growth and swings, above inflation. Vanguard's forecast expects less from US stocks than market history did, and more from international stocks, US and international bonds, and cash. The Fixed-return plan doesn't use this.",
  } satisfies Record<ReturnSource, string>,
  sources: {
    history: `Market history (${HISTORY_FIRST_YEAR}–${HISTORY_LAST_YEAR})`,
    forecast: "Vanguard's forecast",
  } satisfies Record<ReturnSource, string>,
  unusedBecause: {
    ownRates: "Not used: Money Guy grows at its own rates.",
    centred:
      "Not used: the Simulation is centred on your Growth rates (Settings → Growth and glide paths).",
  },
  /** What the Simulation bar names instead while the run doesn't take the pick. */
  centredOn: {
    ownRates: `Centred on ${MONEY_GUY_BASED_RATES}`,
    centred: "Centred on your growth rates",
  },
} as const;
