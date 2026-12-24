/** Simple: retirement money as one tax-free pot. Advanced: every account, taxed. */
export const SIMULATION_TAX_MODES = ["simple", "advanced"] as const;
export type SimulationTaxMode = (typeof SIMULATION_TAX_MODES)[number];
