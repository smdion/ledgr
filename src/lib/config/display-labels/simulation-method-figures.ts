// The Simulation's figures the methodology pages state, apart from the projection's labels so
// those pages don't bundle them.
import {
  DEFAULT_SIMULATION_INFLATION_RISK,
  SHORTFALL_MATERIALITY,
  SIMULATION_DEFAULT_TRIALS,
} from "@/lib/constants";
import { formatNumber } from "@/lib/utils/format";
import { SIMULATION_PRESET_LABELS } from "./glide-path-names";

/** The Simulation's figures the methodology pages state, read from the constants that set
 *  them. `shortfallFloor`: a year's shortfall counts as unmet need only above it. */
export const SIMULATION_METHOD_FIGURES = {
  presets: SIMULATION_PRESET_LABELS,
  trials: formatNumber(SIMULATION_DEFAULT_TRIALS),
  inflationSpread: `${Math.round(DEFAULT_SIMULATION_INFLATION_RISK.stdDev * 1000) / 10}%`,
  shortfallFloor: `$${SHORTFALL_MATERIALITY.minimum} or ${Math.round(SHORTFALL_MATERIALITY.shareOfNeed * 100)}% of the year's need`,
} as const;
