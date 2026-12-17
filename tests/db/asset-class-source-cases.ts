/** Rows for the asset-class source tag: the preset rows as shipped before
 *  it, built back from today's file. */
import type { SimulationPresetsFile } from "@/lib/db/migrate/reference-reconcile-core";

export const TAG = "0042_v0113_asset_class_source";

/** The stock row as shipped before the tag. */
export const OLD_STOCK = { mean_return: 0.1, std_dev: 0.16 };

/** Today's shipped file as an install set up before the tag holds it: the
 *  old stock figures, and no source, years or kind. */
export function shippedBeforeTag(file: SimulationPresetsFile) {
  return {
    classes: file.asset_class_params.map((c) => ({
      name: c.name,
      mean_return:
        c.name === "US Equities" ? OLD_STOCK.mean_return : c.mean_return,
      std_dev: c.name === "US Equities" ? OLD_STOCK.std_dev : c.std_dev,
      sort_order: c.sort_order,
      is_active: c.is_active,
    })),
    presets: file.mc_presets,
    mixes: file.mc_preset_glide_paths,
  };
}

/** One statement per class, preset and mix row of the old shipped set, ids
 *  numbered from 1 in file order, in either dialect's placeholders. */
export function insertsBeforeTag(
  file: SimulationPresetsFile,
  dialect: "pg" | "sqlite",
): { sql: string; params: unknown[] }[] {
  const old = shippedBeforeTag(file);
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      dialect === "pg" ? `$${i + 1}` : "?",
    ).join(", ");
  const bool = (b: boolean) => (dialect === "pg" ? b : b ? 1 : 0);
  const classId = (name: string) =>
    old.classes.findIndex((c) => c.name === name) + 1;
  const presetId = (key: string) =>
    old.presets.findIndex((p) => p.key === key) + 1;
  return [
    ...old.classes.map((c, i) => ({
      sql: `INSERT INTO asset_class_params (id, name, mean_return, std_dev, sort_order, is_active) VALUES (${at(6)})`,
      params: [
        i + 1,
        c.name,
        c.mean_return.toFixed(6),
        c.std_dev.toFixed(6),
        c.sort_order,
        bool(c.is_active),
      ],
    })),
    ...old.presets.map((p, i) => ({
      sql: `INSERT INTO mc_presets (id, key, label, description, return_multiplier, vol_multiplier, inflation_mean, inflation_std_dev, default_trials, return_clamp_min, return_clamp_max, sort_order, is_active) VALUES (${at(13)})`,
      params: [
        i + 1,
        p.key,
        p.label,
        p.description,
        p.return_multiplier.toFixed(6),
        p.vol_multiplier.toFixed(6),
        p.inflation_mean.toFixed(6),
        p.inflation_std_dev.toFixed(6),
        p.default_trials,
        p.return_clamp_min.toFixed(6),
        p.return_clamp_max.toFixed(6),
        p.sort_order,
        bool(p.is_active),
      ],
    })),
    ...old.mixes.map((g) => ({
      sql: `INSERT INTO mc_preset_glide_paths (preset_id, age, asset_class_id, allocation) VALUES (${at(4)})`,
      params: [
        presetId(g.preset),
        g.age,
        classId(g.asset_class),
        g.allocation.toFixed(6),
      ],
    })),
  ];
}
