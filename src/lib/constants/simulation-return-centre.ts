/** What a Simulation's typical run compounds at: the household's return table, or the preset's
 *  own asset-class returns. */
export const SIMULATION_RETURN_CENTRES = ["table", "preset"] as const;
export type SimulationReturnCentre = (typeof SIMULATION_RETURN_CENTRES)[number];

/** The centre when the household has saved none. */
export const DEFAULT_RETURN_CENTRE: SimulationReturnCentre = "table";
