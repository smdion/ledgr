// The Retirement page's Trials and Tax Mode: saved for the household, read by every Simulation.
import { DEFAULT_SIMULATION } from "@/lib/constants";
import type { SimulationTaxMode } from "@/lib/constants/simulation-tax-modes";
import { PERMISSION_LABELS } from "./remedy";

/** Each saved field by the box that shows it: the boxes' labels and the help that points at them. */
export const SIMULATION_RUN_FIELD_NAMES = {
  numTrials: "Trials",
  taxMode: "Tax Mode",
} as const;
const FIELD_NAMES = SIMULATION_RUN_FIELD_NAMES;
const TAX_MODE_NAMES: Record<SimulationTaxMode, string> = {
  simple: "Simple",
  advanced: "Advanced",
};

export const SIMULATION_RUN_SETTINGS_LABELS = {
  /** The Trials box's hover. */
  trialsTitle: `${FIELD_NAMES.numTrials} for every Simulation, Coast FIRE's included. Saved for the household.`,
  /** One pick in the Trials box; a count above the default says what it costs. */
  trialsChoice: (trials: number) =>
    `${trials.toLocaleString("en-US")}${trials > DEFAULT_SIMULATION.numTrials ? " (takes a few minutes)" : ""}`,
  /** The Tax Mode's two picks. */
  taxModes: TAX_MODE_NAMES,
  /** Both boxes' hover for someone who can't change them. */
  readOnly: `Saved for the household. Changing it needs the ${PERMISSION_LABELS.scenario} permission.`,
  /** A saved value this version can't read, named; it runs the default until a new pick. */
  unreadable: (fields: readonly (keyof typeof FIELD_NAMES)[]) =>
    `This version can't read the saved ${fields.map((f) => FIELD_NAMES[f]).join(" and ")}, so every Simulation uses the default until you pick one.`,
} as const;
