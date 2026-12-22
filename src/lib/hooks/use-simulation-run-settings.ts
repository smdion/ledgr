"use client";

import { comparisonRunWords } from "@/lib/config/display-labels/simulation-results";
import { trpc } from "@/lib/trpc";
import { simulationRunSettingsFrom } from "@/lib/pure/simulation/run-settings";

/** The household's saved Trials and Tax Mode, as every Simulation runs them, from the app settings
 *  the page has already loaded (usePersistedSetting's query); the defaults until they load. */
export function useSimulationRunSettings() {
  const { data } = trpc.settings.appSettings.list.useQuery(undefined, {
    staleTime: 60_000,
  });
  return simulationRunSettingsFrom(data ?? []);
}

/** The strategy comparison's own run in words: its fixed trials in the saved Tax Mode. */
export function useComparisonRunWords() {
  return comparisonRunWords(useSimulationRunSettings().taxMode);
}
