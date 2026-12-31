/** "Social Security comes out of this amount" becomes one stored choice. Earlier versions kept one
 *  per strategy, and the plan read only the running strategy's: that one is kept, so no plan moves. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

export const ONE_VALUE_TAG = "0024_v0128_one_value";

const SETTINGS = "retirement_settings";

/** Each strategy that has the choice, and the column it was kept in. A literal: what a backup holds
 *  doesn't follow later changes to the strategy config. */
const COLUMN_BY_STRATEGY: Readonly<Record<string, string>> = {
  constant_percentage: "cp_ss_in_amount",
  endowment: "en_ss_in_amount",
  vanguard_dynamic: "vd_ss_in_amount",
  rmd_spending: "rmd_ss_in_amount",
  vpw: "vpw_ss_in_amount",
};

/** SQLite stores a boolean as 0 or 1. Null meant off. */
const isOn = (value: unknown) => value === true || value === 1;

/** The running strategy's choice. A strategy without one: the choice all five hold, else off, which
 *  is the published method and the default. */
function oneChoice(row: Row): boolean {
  const running = COLUMN_BY_STRATEGY[String(row["withdrawal_strategy"])];
  if (running) return isOn(row[running]);
  return Object.values(COLUMN_BY_STRATEGY).every((column) => isOn(row[column]));
}

/** Whether an earlier version stored a choice for any strategy. */
const holdsOldChoice = (row: Row) =>
  Object.values(COLUMN_BY_STRATEGY).some((column) => !isEmpty(row[column]));

// Gated on the new column, and on an old one that holds something: nothing writes the old ones any
// more, and "off" is written too, so a replay or a restore of a newer backup leaves a choice alone.
export const SOCIAL_SECURITY_IN_AMOUNT_CONVERTER = {
  tables: [SETTINGS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = rowsOf(tables, SETTINGS)
      .filter((row) => isEmpty(row["ss_in_amount"]) && holdsOldChoice(row))
      .map((row) => ({
        table: SETTINGS,
        id: Number(row["id"]),
        set: { ss_in_amount: oneChoice(row) },
      }));
    return {
      updates,
      notes: [
        `${updates.length} retirement settings given one Social Security choice`,
      ],
    };
  },
} as const;
