/** The Retirement page's old Returns control: the household's return table, or the preset's
 *  own asset-class returns. It sets nothing; the profile's growth choice decides. */
export type SimulationReturnCentre = "table" | "preset";

/** The centre when the household has saved none. */
export const DEFAULT_RETURN_CENTRE: SimulationReturnCentre = "table";
