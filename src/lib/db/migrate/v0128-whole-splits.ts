/** Saved withdrawal splits that leave an account type out gain it at 0%, as the plan reads it. */
// No import from migration-converters.ts, which registers this one.
import { jsonObject, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const SETTINGS = "retirement_settings";

/** The account types a saved split holds, as of this tag. */
const CATEGORIES = ["401k", "403b", "ira", "hsa", "brokerage"] as const;

// Gated on a missing account type. Splits the plan can't run on gain it too: 0% changes no share
// and no total, so they stay as unreadable as they were.
export const WHOLE_SPLITS_CONVERTER = {
  tables: [SETTINGS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates = rowsOf(tables, SETTINGS).flatMap((row): Update[] => {
      const splits = jsonObject(row["withdrawal_splits"]);
      const missing = CATEGORIES.filter(
        (c) => splits && !Object.hasOwn(splits, c),
      );
      if (missing.length === 0) return [];
      const added = Object.fromEntries(missing.map((c) => [c, 0]));
      return [
        {
          table: SETTINGS,
          id: Number(row["id"]),
          set: { withdrawal_splits: { ...splits, ...added } },
        },
      ];
    });
    return {
      updates,
      notes: [
        `${updates.length} saved withdrawal splits gained the account types they left out, at 0%`,
      ],
    };
  },
} as const;
