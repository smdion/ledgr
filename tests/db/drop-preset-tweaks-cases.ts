/**
 * Invented rows for the preset tweaks tag's migrator tests (SQLite and PostgreSQL): an install
 * at the tag before it, holding the preset rows as shipped then (asset-class-source-cases), a
 * set of tweaks on one preset row and a return override, with what the tag leaves.
 */
export const TAG = "0043_v0113_drop_preset_tweaks";

/** The table the tag drops. */
export const DROPPED_TABLE = "mc_preset_return_overrides";

/** The columns the tag drops from `mc_presets`, with the values set on preset 2. */
export const TWEAKS = {
  description: "Example description",
  return_multiplier: "0.500000",
  vol_multiplier: "1.500000",
  inflation_mean: "0.040000",
  inflation_std_dev: "0.020000",
  return_clamp_min: "-0.300000",
  return_clamp_max: "0.600000",
};

/** The tweaked preset row and the class its override names. */
export const PRESET_ID = 2;
export const CLASS_ID = 1;

/** One return override on preset 2. */
export const OVERRIDE = {
  id: 9,
  preset_id: PRESET_ID,
  asset_class_id: CLASS_ID,
  mean_return: "0.050000",
};

/** The columns `mc_presets` keeps, in table order. */
export const KEPT_COLUMNS = [
  "id",
  "key",
  "label",
  "default_trials",
  "sort_order",
  "is_active",
];
