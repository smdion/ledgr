/** The household's saved Trials and Tax Mode, which every Simulation runs on: the page's run, the
 *  Coast FIRE runs and the readings. An install that never saved one reads the defaults. */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { SK_SIMULATION_RUN_SETTINGS } from "@/lib/constants/settings-keys";

/** The trial counts the Trials setting offers. */
export const SIMULATION_TRIAL_CHOICES = [500, 1000, 2500, 5000] as const;
/** Simple: retirement money as one tax-free pot. Advanced: every account, taxed. */
export const SIMULATION_TAX_MODES = ["simple", "advanced"] as const;
export type SimulationTaxMode = (typeof SIMULATION_TAX_MODES)[number];

export type SimulationRunSettings = {
  numTrials: number;
  taxMode: SimulationTaxMode;
};

const isTrialChoice = (value: unknown): value is number =>
  SIMULATION_TRIAL_CHOICES.some((choice) => choice === value);
const isTaxMode = (value: unknown): value is SimulationTaxMode =>
  SIMULATION_TAX_MODES.some((mode) => mode === value);

/** The settings as stored. A saved field this version can't read reads as its default, and
 *  `unreadable` names it. */
export function readSimulationRunSettings(
  stored: unknown,
): SimulationRunSettings & { unreadable: (keyof SimulationRunSettings)[] } {
  const isMap =
    typeof stored === "object" && stored !== null && !Array.isArray(stored);
  const saved = new Map<string, unknown>(isMap ? Object.entries(stored) : []);
  const unreadable: (keyof SimulationRunSettings)[] = [];
  const read = <T>(
    key: keyof SimulationRunSettings,
    fits: (value: unknown) => value is T,
    fallback: T,
  ): T => {
    const value = saved.get(key);
    if (fits(value)) return value;
    if (stored !== null && (!isMap || value !== undefined))
      unreadable.push(key);
    return fallback;
  };
  return {
    numTrials: read("numTrials", isTrialChoice, DEFAULT_SIMULATION.numTrials),
    taxMode: read("taxMode", isTaxMode, DEFAULT_SIMULATION.taxMode),
    unreadable,
  };
}

/** The saved settings, from the app settings rows a request or a page has already read. */
export function simulationRunSettingsFrom(
  rows: readonly { key: string; value?: unknown }[],
) {
  const row = rows.find((r) => r.key === SK_SIMULATION_RUN_SETTINGS);
  return readSimulationRunSettings(row?.value ?? null);
}
