import { DEFAULT_SIMULATION, SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { SIMULATION_RETURN_CENTRES } from "@/lib/constants/simulation-return-centre";
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

/** Accepted from the page's calls and not read: the services take the active Retirement
 *  Profile's glide path and growth instead. */
export const returnCentreInput = z.enum(SIMULATION_RETURN_CENTRES).optional();

/** The page's old Simulation choices, preset and return centre: accepted, not read (above). */
export const simulationChoiceInput = {
  preset: z.enum(SIMULATION_PRESET_KEYS).default(DEFAULT_SIMULATION.preset),
  returnCentre: returnCentreInput,
};

/** What the strategy comparison and analysis both take: the plan, and the old Simulation choices
 *  (accepted, not read; above). */
export const strategyScopeInput = {
  preset: z.enum(SIMULATION_PRESET_KEYS).optional(),
  returnCentre: returnCentreInput,
  selection: profileSelectionSchema.optional(),
  snapshotId: zId.optional(),
};
