/** What the tags after the squashed baseline drop, on restore: their SQL drops it with no
 *  converter, so a restore strips it from an older backup. */
import { isRow } from "./converter-rows";

/** The columns the tags' SQL drops, by table. */
const DROPPED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  annual_performance: ["is_immutable"],
};

/** Restore, after every converter has read them: an older backup loses what the tags drop. */
export function dropV0114(tables: Record<string, unknown[]>): void {
  for (const [table, columns] of Object.entries(DROPPED_COLUMNS))
    for (const row of (tables[table] ?? []).filter(isRow))
      for (const column of columns) delete row[column];
}
