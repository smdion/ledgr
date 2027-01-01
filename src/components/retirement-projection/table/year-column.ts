/** The Year column of the projection table, which stays put on a phone. */
import { TABLE_FIXED_CELL } from "@/components/ui/table-frame";

/** A year's cell: under the fixed header row, on its own row's colour. */
export const YEAR_CELL = `py-1.5 pr-2 max-md:z-5 max-md:bg-inherit ${TABLE_FIXED_CELL}`;

/** A year's row. `tint` marks a special year. The Year cell takes the row's colour, so below `md`
 *  the row is solid even with no tint and under the pointer. */
export const yearRowClass = (tint: string) =>
  `border-subtle hover:bg-surface-elevated/60 max-md:hover:bg-surface-elevated border-b transition-colors ${
    tint || "max-md:bg-surface-sunken"
  }`;
