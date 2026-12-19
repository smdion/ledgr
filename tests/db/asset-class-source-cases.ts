/** Rows for the asset-class source tag: the preset rows as shipped before
 *  it (built back from today's file), and invented rows a household could
 *  hold (a class with its own figures, a class it added), with what the
 *  tag leaves in each. */
import type { SimulationPresetsFile } from "@/lib/db/migrate/reference-reconcile-core";

export const TAG = "0042_v0113_asset_class_source";

/** The class rows as shipped before the tag: no source, years or kind. */
export const shippedBeforeTag = () =>
  (
    [
      ["US Equities", 0.1, 0.16],
      ["International Equities", 0.08, 0.17],
      ["US Bonds", 0.05, 0.05],
      ["International Bonds", 0.045, 0.05],
      ["TIPS", 0.035, 0.04],
      ["Cash", 0.03, 0.01],
    ] as const
  ).map(([name, mean_return, std_dev], i) => ({
    name,
    mean_return,
    std_dev,
    sort_order: i + 1,
    is_active: true,
  }));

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
