/** The one-active-budget-profile tag, live and on restore: of the profiles
 *  marked active, the lowest id (pickActiveBudgetProfile's pick) stays active
 *  and the others become inactive before the unique index goes on. */
// No import from migration-converters.ts, which registers this one.
import { asBool, isRow, type Update } from "./converter-rows";

/** The one-active-budget-profile tag. */
export const ONE_ACTIVE_BUDGET_PROFILE_TAG =
  "0039_v0113_one_active_budget_profile";

const TABLE = "budget_profiles";

/** A flag every reader and the index read as true, on either dialect. */
const plainTrue = (v: unknown) => v === true || v === 1;

// Gated on a boolean: the others read as active get false, and the kept row
// gets true where it was stored in another spelling ("true" text reads as
// inactive on SQLite). A replay finds one plain true and writes nothing.
export const ONE_ACTIVE_BUDGET_PROFILE_CONVERTER = {
  tables: [TABLE],
  runs: "beforeSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const active = (tables[TABLE] ?? [])
      .filter(isRow)
      .filter((row) => asBool(row["is_active"]) === true)
      .sort((a, b) => Number(a["id"]) - Number(b["id"]));
    const [kept, ...others] = active;
    const updates: Update[] = others.map((row) => ({
      table: TABLE,
      id: Number(row["id"]),
      set: { is_active: false },
    }));
    if (kept && !plainTrue(kept["is_active"]))
      updates.unshift({
        table: TABLE,
        id: Number(kept["id"]),
        set: { is_active: true },
      });
    return {
      updates,
      notes: [
        `budget profiles marked inactive: ${others.length} of ${active.length} marked active` +
          (kept ? ` (id ${String(kept["id"])} stays active)` : ""),
      ],
    };
  },
} as const;
