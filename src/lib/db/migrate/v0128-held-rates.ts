/** A saved plan rate outside what a save takes becomes the rate the plan already runs on: inflation,
 *  the Spending raise, the tax multiplier, and a person's pay raise. */
// No import from migration-converters.ts, which registers this one.
import {
  clampInflationRate,
  clampPostRetirementRaise,
  clampSalaryRaise,
} from "../../pure/simulation/inflation-rate";
import { readTaxMultiplier } from "../../pure/tax/tax-multiplier";
import { toNumber } from "../../utils/numbers";
import { isEmpty, noteWhere, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const SETTINGS = "retirement_settings";
const PERSON_ROWS = "retirement_profile_people";

/** Each rate's table and column, and the plan's own reader of it. */
const RATES: readonly [
  table: string,
  column: string,
  read: (stored: string) => number,
][] = [
  [SETTINGS, "annual_inflation", (v) => clampInflationRate(toNumber(v))],
  [
    SETTINGS,
    "post_retirement_inflation",
    (v) => clampPostRetirementRaise(toNumber(v)),
  ],
  [SETTINGS, "tax_multiplier", (v) => readTaxMultiplier(v).multiplier],
  [PERSON_ROWS, "salary_annual_increase", (v) => clampSalaryRaise(toNumber(v))],
];

// Gated on a rate its reader changes: a replay finds none. One that isn't a number stays, unless
// its reader gives it one (the tax multiplier's does).
export const HELD_RATES_CONVERTER = {
  tables: [SETTINGS, PERSON_ROWS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = [];
    const places: string[] = [];
    for (const [table, column, read] of RATES)
      for (const row of rowsOf(tables, table)) {
        const stored = row[column];
        if (isEmpty(stored)) continue;
        const asRead = read(String(stored));
        if (Object.is(asRead, toNumber(String(stored)))) continue;
        const id = Number(row["id"]);
        updates.push({ table, id, set: { [column]: String(asRead) } });
        places.push(`${table} ${id} ${column}`);
      }
    return {
      updates,
      notes: [
        noteWhere(
          "saved plan rates outside their limits set to the limit the plan runs on",
          places,
        ),
      ],
    };
  },
} as const;
