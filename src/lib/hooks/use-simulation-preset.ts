"use client";

/**
 * The Retirement page's Simulation choices, held for this visit: the preset, and what returns a
 * typical run centres on. The server reads the active Retirement Profile's glide path and growth.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_SIMULATION, type SimulationPresetKey } from "@/lib/constants";
import {
  DEFAULT_RETURN_CENTRE,
  type SimulationReturnCentre,
} from "@/lib/constants/simulation-return-centre";

/** A choice held for this visit. */
function simulationChoice<Choice extends string>(fallback: Choice) {
  let visitChoice: Choice | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return function useChoice(): [Choice, (choice: Choice) => void] {
    const held = useSyncExternalStore(
      subscribe,
      () => visitChoice,
      () => null,
    );
    const set = useCallback((choice: Choice) => {
      visitChoice = choice;
      listeners.forEach((l) => l());
    }, []);
    return [held ?? fallback, set];
  };
}

export const useSimulationPreset = simulationChoice<SimulationPresetKey>(
  DEFAULT_SIMULATION.preset,
);

export const useSimulationReturnCentre =
  simulationChoice<SimulationReturnCentre>(DEFAULT_RETURN_CENTRE);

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
