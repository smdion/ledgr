/** A Retirement Profile's settings become one row. Earlier versions kept one per person, edited the
 *  primary person's and read only that one: it is kept, so no plan moves. */
// No import from migration-converters.ts, which registers this one.
import type { RowDelete } from "./converter-writes";
import {
  householdRows,
  primaryPersonId,
  rowsOf,
} from "./v0112-retirement-one-source";

export const ONE_SETTINGS_ROW_TAG = "0030_v0128_one_settings_row";

const SETTINGS = "retirement_settings";

// Before the SQL, whose unique index takes one row a profile. Gated on a profile holding several:
// a replay, or a restore of a newer backup, finds one each and deletes nothing.
export const ONE_SETTINGS_ROW_CONVERTER = {
  tables: ["people", SETTINGS],
  runs: "beforeSql",
  rowCounts: { shrinks: [SETTINGS] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const rows = rowsOf(tables, SETTINGS);
    const kept = new Set(
      householdRows(rows, primaryPersonId(rowsOf(tables, "people"))).values(),
    );
    const deletes: RowDelete[] = rows
      .filter((row) => !kept.has(row))
      .map((row) => ({ table: SETTINGS, id: Number(row["id"]) }));
    return {
      updates: [],
      deletes,
      notes: [
        `${deletes.length} unread copies of a Retirement Profile's settings deleted`,
      ],
    };
  },
} as const;
