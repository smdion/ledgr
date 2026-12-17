/** Rows for the asset-class source tag: the preset rows as shipped before
 *  it (built back from today's file), and invented rows a household could
 *  hold (a class with its own figures, a class it added), with what the
 *  tag leaves in each. */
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

/** What an upgraded install's class rows must read: the shipped file's
 *  figures, source, years and kind, by name. */
export function shippedView(file: SimulationPresetsFile) {
  return file.asset_class_params
    .map((c) => ({
      name: c.name,
      mean_return: c.mean_return,
      std_dev: c.std_dev,
      source: c.source,
      first_year: c.first_year,
      last_year: c.last_year,
      kind: c.kind,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const yearOf = (v: unknown) => (v == null ? null : Number(v));

/** The same view read back from stored rows (either dialect's forms). */
export function storedView(classes: readonly Record<string, unknown>[]) {
  return classes
    .map((c) => ({
      name: String(c["name"]),
      mean_return: Number(c["mean_return"]),
      std_dev: Number(c["std_dev"]),
      source: c["source"] ?? null,
      first_year: yearOf(c["first_year"]),
      last_year: yearOf(c["last_year"]),
      kind: c["kind"] ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Invented household rows on top of the old shipped set (by id), each in
 *  a stored form a dialect or a backup gives: Cash at its own figures and a
 *  class the household added. The tag keeps their figures. */
export const HOUSEHOLD_EDITS = {
  /** Cash (id 6) holds 0.03 / 0.02. */
  cashStdDev: "0.02",
  addedClass: {
    id: 7,
    name: "Invented Real Estate",
    mean_return: 0.07,
    std_dev: "0.180000",
    sort_order: 7,
    is_active: true,
  },
};

/** The converter's notes over the old shipped set with HOUSEHOLD_EDITS:
 *  ids 6 and 7 keep their figures with no source. */
export const EDITED_NOTES = [
  "7 asset classes given a kind, 1 stock row re-sourced; 2 hold figures other than the old shipped ones and keep them with no source (ids 6, 7)",
];

/** The notes over the old shipped set alone. */
export const SHIPPED_NOTES = [
  "6 asset classes given a kind, 1 stock row re-sourced; 0 hold figures other than the old shipped ones and keep them with no source",
];
