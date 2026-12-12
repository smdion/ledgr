/**
 * The Simulation's one bar and the tone a rate takes against it. A verdict module
 * (`check:layers`, `headlines-come-from-readings`): a reading judges a rate.
 */
import { SIMULATION_TONE_CLASS } from "./simulation-tones";

/** Success rate at which a plan is "confident" (e.g. Coast FIRE reachability, strategy diagnosis). */
export const SIMULATION_CONFIDENCE_THRESHOLD = 0.9;

/** Where a Simulation rate (success, spending or budget stability) turns
 *  green (the one Simulation bar), else amber, else red — the dashboard and
 *  the strategy comparison. */
export const SIMULATION_RATE_TONES = {
  green: SIMULATION_CONFIDENCE_THRESHOLD,
  amber: 0.75,
} as const;

export function simulationRateTone(rate: number): "green" | "amber" | "red" {
  if (rate >= SIMULATION_RATE_TONES.green) return "green";
  if (rate >= SIMULATION_RATE_TONES.amber) return "amber";
  return "red";
}

/** The classes for a Simulation rate's tone. */
export function simulationToneClass(rate: number) {
  return SIMULATION_TONE_CLASS[simulationRateTone(rate)];
}
