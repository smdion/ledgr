// Settings → Retirement: the three switches that start a run on their own.
import { DEFAULT_SIMULATION } from "@/lib/constants";

export const RETIREMENT_AUTO_RUN_LABELS = {
  heading: "Run automatically",
  projection: {
    name: "The projection",
    help: "Your year-by-year plan at fixed returns. Runs when you open Retirement or change something. Off: you start it yourself.",
  },
  simulation: {
    name: "The Simulation",
    help: `${DEFAULT_SIMULATION.numTrials.toLocaleString()} random futures, run after the projection. Off: you start it yourself.`,
  },
  coastFireSimulation: {
    name: "The Coast FIRE Simulation",
    help: "Runs each time you open Retirement, which makes the page slower. Off: it runs when you pick As early as possible or Today, or press Run.",
  },
} as const;
