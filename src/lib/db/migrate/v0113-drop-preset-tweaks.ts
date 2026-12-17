/** The preset tweaks tag, live and on restore: the glide paths keep no return or volatility
 *  scaling, inflation, clamp, description or per-class return of their own. Its SQL drops them,
 *  with no converter; a restore strips them from an older backup. */
import { isRow } from "./converter-rows";

/** The preset tweaks tag. */
export const DROP_PRESET_TWEAKS_TAG = "0043_v0113_drop_preset_tweaks";

/** The table the tag's SQL drops. */
export const DROPPED_PRESET_TABLE = "mc_preset_return_overrides";

/** The `mc_presets` columns the tag's SQL drops. */
const DROPPED_PRESET_COLUMNS = [
  "description",
  "return_multiplier",
  "vol_multiplier",
  "inflation_mean",
  "inflation_std_dev",
  "return_clamp_min",
  "return_clamp_max",
] as const;

/** Restore, after every converter has read them: an older backup's preset rows lose the
 *  dropped columns, and its return overrides go. */
export function dropPresetTweaks(tables: Record<string, unknown[]>): void {
  for (const row of (tables["mc_presets"] ?? []).filter(isRow))
    for (const column of DROPPED_PRESET_COLUMNS) delete row[column];
  delete tables[DROPPED_PRESET_TABLE];
}
