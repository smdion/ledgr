import { DEFAULT_SIMULATION, SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { SIMULATION_RETURN_CENTRES } from "@/lib/constants/simulation-return-centre";
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

/** What a typical run compounds at; absent reads the household's saved choice. */
export const returnCentreInput = z.enum(SIMULATION_RETURN_CENTRES).optional();

/** The Simulation's own choices: the preset (controls return assumptions, volatility, inflation
 *  risk and trial count) and what a typical run compounds at. */
export const simulationChoiceInput = {
  preset: z.enum(SIMULATION_PRESET_KEYS).default(DEFAULT_SIMULATION.preset),
  returnCentre: returnCentreInput,
};

/** What the strategy comparison and analysis both take: the page's Simulation choices (an absent
 *  preset reads Moderate, an absent return centre the return table) and the plan. */
export const strategyScopeInput = {
  preset: z.enum(SIMULATION_PRESET_KEYS).optional(),
  returnCentre: returnCentreInput,
  selection: profileSelectionSchema.optional(),
  snapshotId: zId.optional(),
};
