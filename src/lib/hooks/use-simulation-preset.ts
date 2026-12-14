"use client";

/**
 * The Retirement page's Simulation choices: the preset, and what returns a typical run centres
 * on. Admins save each to the household's settings; anyone else keeps it for this visit
 * (viewers can't write settings).
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { useUser, isAdmin } from "@/lib/context/user-context";
import {
  SK_SIMULATION_PRESET,
  SK_SIMULATION_RETURN_CENTRE,
} from "@/lib/constants/settings-keys";
import {
  DEFAULT_SIMULATION,
  SIMULATION_PRESET_KEYS,
  type SimulationPresetKey,
} from "@/lib/constants";
import {
  DEFAULT_RETURN_CENTRE,
  SIMULATION_RETURN_CENTRES,
  type SimulationReturnCentre,
} from "@/lib/constants/simulation-return-centre";
import { oneOf } from "@/lib/hooks/browser-storage";

/** A choice saved by admins and held per visit by everyone else. */
function simulationChoice<Choice extends string>(
  key: string,
  fallback: Choice,
  choices: readonly Choice[],
) {
  const fits = oneOf(choices);
  let viewerChoice: Choice | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return function useChoice(): [Choice, (choice: Choice) => void] {
    const canSave = isAdmin(useUser());
    const [saved, setSaved] = usePersistedSetting<Choice>(key, fallback, {
      fits,
    });
    const viewer = useSyncExternalStore(
      subscribe,
      () => viewerChoice,
      () => null,
    );
    const set = useCallback(
      (choice: Choice) => {
        if (canSave) return setSaved(choice);
        viewerChoice = choice;
        listeners.forEach((l) => l());
      },
      [canSave, setSaved],
    );
    return [(canSave ? null : viewer) ?? saved, set];
  };
}

export const useSimulationPreset = simulationChoice<SimulationPresetKey>(
  SK_SIMULATION_PRESET,
  DEFAULT_SIMULATION.preset,
  SIMULATION_PRESET_KEYS,
);

export const useSimulationReturnCentre =
  simulationChoice<SimulationReturnCentre>(
    SK_SIMULATION_RETURN_CENTRE,
    DEFAULT_RETURN_CENTRE,
    SIMULATION_RETURN_CENTRES,
  );

/** Both choices, with `choices` as the Simulation's queries take them. */
export function useSimulationChoices() {
  const [preset, setPreset] = useSimulationPreset();
  const [returnCentre, setReturnCentre] = useSimulationReturnCentre();
  const choices = useMemo(
    () => ({ preset, returnCentre }),
    [preset, returnCentre],
  );
  return { choices, preset, setPreset, returnCentre, setReturnCentre };
}
