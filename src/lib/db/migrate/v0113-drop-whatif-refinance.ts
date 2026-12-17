/** The what-if refinance tag, live and on restore: a saved mortgage what-if keeps no refinance
 *  rate or term of its own. Its SQL drops them, with no converter; a restore strips them from an
 *  older backup. */
import { isRow } from "./converter-rows";

/** The what-if refinance tag. */
export const DROP_WHATIF_REFINANCE_TAG = "0044_v0113_drop_whatif_refinance";

/** The table whose columns the tag's SQL drops. */
export const WHATIF_TABLE = "mortgage_what_if_scenarios";

/** The `mortgage_what_if_scenarios` columns the tag's SQL drops. */
const DROPPED_WHATIF_COLUMNS = ["refinance_rate", "refinance_term"] as const;

/** Restore, after every converter: an older backup's what-if rows lose the dropped columns. */
export function dropWhatIfRefinance(tables: Record<string, unknown[]>): void {
  for (const row of (tables[WHATIF_TABLE] ?? []).filter(isRow))
    for (const column of DROPPED_WHATIF_COLUMNS) delete row[column];
}
