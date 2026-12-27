"use client";

import {
  SK_RETIREMENT_COASTFIRE_SIMULATION_AUTOLOAD,
  SK_RETIREMENT_MC_AUTOLOAD,
  SK_RETIREMENT_SIMULATION_AUTOLOAD,
} from "@/lib/constants/settings-keys";
import { useViewChoice } from "@/lib/hooks/use-view-choice";

/** Which Retirement runs start on their own, each with its setter: the switches in Settings and
 *  the page both read this. They choose when a run starts, never a figure. */
export function useRetirementAutoRun() {
  return {
    projection: useViewChoice<boolean>(SK_RETIREMENT_SIMULATION_AUTOLOAD, true),
    simulation: useViewChoice<boolean>(SK_RETIREMENT_MC_AUTOLOAD, true),
    // Off by default: it adds ~4-6s of server work per page load, in return for instant
    // scenario switching.
    coastFireSimulation: useViewChoice<boolean>(
      SK_RETIREMENT_COASTFIRE_SIMULATION_AUTOLOAD,
      false,
    ),
  };
}
