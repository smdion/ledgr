// Settings → Retirement: the three switches that start a run on their own.
import { SIMULATION_RUN_FIELD_NAMES } from "./simulation-run-settings";

export const RETIREMENT_AUTO_RUN_LABELS = {
  heading: "Run automatically",
  projection: {
    name: "The projection",
    help: "Your year-by-year plan at fixed returns. Runs when you open Retirement or change something. Off: you start it yourself.",
  },
  /** The Simulation's switch, at the saved Trials. */
  simulation: (trials: number) => ({
    name: "The Simulation",
    help: `${trials.toLocaleString()} random futures (the ${SIMULATION_RUN_FIELD_NAMES.numTrials} setting on Retirement), run after the projection. Off: you start it yourself.`,
  }),
  coastFireSimulation: {
    name: "The Coast FIRE Simulation",
    help: "Runs each time you open Retirement, which makes the page slower. Off: it runs when you pick As early as possible, or press Run.",
  },
} as const;
