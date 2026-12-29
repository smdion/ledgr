/**
 * Tag 0014's SQL, for a backup from before it: each budget line's "Counts as", once, from the
 * mapping by category name that Settings used to keep, or from its default list when none was
 * saved. A category no mapping names stays unsorted.
 */
import type { CountsAs } from "@/lib/config/enum-values";
import { isRow, jsonArray, jsonObject } from "../migrate/converter-rows";
import { TAGS_SINCE_V09 } from "./schema-tags";

export const COUNTS_AS_TAG = "0014_v0125_budget_line_counts_as";

/** The tags from that one on: a line with nothing in a backup at one was left unsorted. */
const SINCE_COUNTS_AS = new Set(
  TAGS_SINCE_V09.slice(TAGS_SINCE_V09.indexOf(COUNTS_AS_TAG)),
);

/** The mapping's names, in the order that settles a category under two of them, and what each
 *  became. Ramsey's Housing holds repairs and maintenance, so House Upkeep joins it. */
const FORMER_RANGES: readonly (readonly [name: string, kind: CountsAs])[] = [
  ["Housing", "housing"],
  ["Food", "food"],
  ["Transportation", "transportation"],
  ["Utilities", "utilities"],
  ["Insurance", "insurance"],
  ["Savings", "saving"],
  ["Personal", "personal"],
  ["Recreation", "recreation"],
  ["Giving", "giving"],
  ["House Upkeep", "housing"],
];

/** The default list, with water and education where Ramsey has them. The starter budget's "Not in
 *  Emergency Fund" isn't on it: that category mixes giving with saving, so its lines stay unsorted. */
const DEFAULT_MAPPING: Readonly<Record<string, readonly string[]>> = {
  Housing: ["Housing"],
  Food: ["Food"],
  Transportation: ["Transportation"],
  Utilities: ["Utilities", "Water/Sewer"],
  Insurance: ["Insurance"],
  Savings: ["Savings", "Retirement", "Contributions"],
  Personal: ["Personal", "Personal Care", "Education"],
  Recreation: ["Fun Money", "Recreation", "Travel"],
  Giving: ["Giving"],
  "House Upkeep": ["House Upkeep", "Maintenance"],
};

/** Fills `counts_as` on a backup's budget lines, when the backup is from before the tag. */
export function fillCountsAs(
  tables: Record<string, unknown[]>,
  schemaVersion: string,
): void {
  if (SINCE_COUNTS_AS.has(schemaVersion)) return;
  const saved = (tables["app_settings"] ?? [])
    .filter(isRow)
    .find((s) => s["key"] === "living_cost_mapping");
  const mapping = jsonObject(saved?.["value"]) ?? DEFAULT_MAPPING;
  const kindOf = new Map<unknown, CountsAs>();
  for (const [name, kind] of FORMER_RANGES)
    for (const category of jsonArray(mapping[name]) ?? [])
      if (!kindOf.has(category)) kindOf.set(category, kind);
  for (const line of (tables["budget_items"] ?? []).filter(isRow))
    line["counts_as"] = kindOf.get(line["category"]) ?? null;
}
