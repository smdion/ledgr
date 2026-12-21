// The Retirement page's Trials and Tax Mode: saved for the household, read by every Simulation.
import { PERMISSION_LABELS } from "./remedy";

/** Each saved field by the box that shows it. */
const FIELD_NAMES = { numTrials: "Trials", taxMode: "Tax Mode" } as const;

export const SIMULATION_RUN_SETTINGS_LABELS = {
  /** Both boxes' hover for someone who can't change them. */
  readOnly: `Saved for the household. Changing it needs the ${PERMISSION_LABELS.scenario} permission.`,
  /** A saved value this version can't read, named; it runs the default until a new pick. */
  unreadable: (fields: readonly (keyof typeof FIELD_NAMES)[]) =>
    `This version can't read the saved ${fields.map((f) => FIELD_NAMES[f]).join(" and ")}, so every Simulation uses the default until you pick one.`,
} as const;
