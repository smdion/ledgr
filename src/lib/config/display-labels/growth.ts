// The growth model's notes to the household after the move to one glide path, and why a mix
// set aside then can't be used today. Read by the Retirement profile's growth card.
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { SIMULATION_PRESET_LABELS } from "./retirement-projection";

/** A note by its stored kind; `value` is the stored text it names, when it has one. */
export function growthModelNote(kind: string, value?: string): string {
  switch (kind) {
    case "customNoMix":
      return `Your Simulation had no glide path it could use; it now uses ${SIMULATION_PRESET_LABELS.default}.`;
    case "unknownPreset":
      return `Your saved Simulation preset "${value ?? ""}" isn't one this version of Ledgr knows; it now uses ${SIMULATION_PRESET_LABELS.default}.`;
    case "centrePreset":
      return 'Your Simulation now draws from your glide path\'s own returns. To centre it on your growth rates, like the year-by-year projection, turn on "Centre the Simulation on my rate table" in Settings → Reference Data.';
    case "ratesFilled":
      return "Your growth rate table was empty, so your profiles grow at Ledgr's default rates (the Money Guy rule). See them in Settings → Reference Data.";
    default:
      return `A note this version of Ledgr can't read (${kind}).`;
  }
}

/** What a set-aside mix was, by where it came from; `preset` is a preset entry's stored key. */
export function setAsideText(
  source: "benchmarks" | "custom" | "preset",
  preset: string | null,
): string {
  if (source === "benchmarks")
    return "Ledgr now uses one glide path, your retirement profile's. The target you set on Benchmarks is saved.";
  if (source === "custom")
    return "An edit to Custom's glide path was never used by your Simulation. It is saved.";
  const key = SIMULATION_PRESET_KEYS.find((k) => k === preset);
  const label = key ? SIMULATION_PRESET_LABELS[key] : `"${preset ?? ""}"`;
  return `Your Simulation used the ${label} glide path before you had a retirement profile. It is saved.`;
}

/** Settings' switch that centres the Simulation on the growth rate table, its tip, and the note
 *  when its stored value can't be read. */
export const SIMULATION_CENTRE_LABELS = {
  label: "Centre the Simulation on my rate table",
  tip: "On: a typical Simulation run grows at your growth rate table, like the Fixed-return plan. Off: it grows at your glide path's own returns.",
  unreadable:
    "The saved choice to centre the Simulation on your growth rate table can't be read by this version, so the Simulation isn't centred.",
} as const;

/** Why a mix can't be a profile's glide path today, by the server's issue. */
export const MIX_ISSUE_TEXT = {
  none: "",
  no_rows: "It has no mix Ledgr can read.",
  off_100: "A row doesn't add up to 100%.",
  gone_class: "A row names an asset class that was deleted.",
} as const;
