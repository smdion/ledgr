/** The drop tag, live and on restore: tag 0031 copied the per-person budget
 *  changes onto every Retirement Profile, so their table goes (the tag's SQL)
 *  with the app setting that marked the copy. */
// No import from migration-converters.ts, which registers this one.
import { isRow } from "./converter-rows";
import type { RowDelete } from "./converter-writes";
import { BUDGET_CHANGES_COPIED_KEY } from "./v0112-budget-changes";

/** The drop tag. */
export const DROP_BUDGET_OVERRIDES_TAG =
  "0038_v0113_drop_retirement_budget_overrides";

/** The table the tag's SQL drops; a restore strips it from an older backup. */
export const DROPPED_BUDGET_TABLE = "retirement_budget_overrides";

/** App setting keys the tag retires. Only ever grows. */
const RETIRED_KEYS: readonly string[] = [BUDGET_CHANGES_COPIED_KEY];

// Before the SQL, so it counts the table's rows before the DROP. Deletes by
// an explicit retired key, by id: a replay finds nothing left to delete.
export const DROP_BUDGET_OVERRIDES_CONVERTER = {
  tables: ["app_settings", DROPPED_BUDGET_TABLE],
  runs: "beforeSql",
  rowCounts: { shrinks: ["app_settings"], drops: [DROPPED_BUDGET_TABLE] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const deletes: RowDelete[] = (tables["app_settings"] ?? [])
      .filter(isRow)
      .filter((s) => RETIRED_KEYS.includes(String(s["key"])))
      .map((s) => ({ table: "app_settings", id: Number(s["id"]) }));
    const old = (tables[DROPPED_BUDGET_TABLE] ?? []).length;
    return {
      updates: [],
      deletes,
      notes: [
        `${deletes.length} retired app settings deleted`,
        `rows in ${DROPPED_BUDGET_TABLE}, which the tag drops: ${old}`,
      ],
    };
  },
} as const;
