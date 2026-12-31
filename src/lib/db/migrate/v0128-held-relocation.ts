/** A saved Relocation comparison's amounts outside what a save takes become the ones it is already
 *  read as: a typed monthly amount below 0 as none, a large purchase's field as the nearest value a
 *  save takes, and a year adjustment below 0 as no adjustment. */
// No import from migration-converters.ts, which registers this one.
import {
  PURCHASE_FIELD_READS,
  readTypedAmounts,
} from "../../pure/retirement/relocation-amounts";
import { yearAdjustmentGap } from "../../pure/retirement/year-adjustment-gap";
import {
  isEmpty,
  isRow,
  jsonObject,
  noteWhere,
  type Row,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const SCENARIOS = "relocation_scenarios";

const amountOf = (v: unknown) => (typeof v === "number" ? v : null);

/** The typed monthly amounts that read as none. */
function typedAmounts(params: Row): Row {
  const stored = {
    currentExpenseOverride: amountOf(params["currentExpenseOverride"]),
    relocationExpenseOverride: amountOf(params["relocationExpenseOverride"]),
  };
  const read = readTypedAmounts(stored);
  return {
    ...(read.current !== stored.currentExpenseOverride && {
      currentExpenseOverride: read.current,
    }),
    ...(read.relocation !== stored.relocationExpenseOverride && {
      relocationExpenseOverride: read.relocation,
    }),
  };
}

/** A large purchase with each field as read; the same one when none reads differently. */
function purchaseAsRead(purchase: unknown): unknown {
  if (!isRow(purchase)) return purchase;
  const changed = PURCHASE_FIELD_READS.flatMap(([field, nearest]) => {
    const stored = purchase[field];
    if (typeof stored !== "number" || nearest(stored) === stored) return [];
    return [[field, nearest(stored)] as const];
  });
  return changed.length === 0
    ? purchase
    : { ...purchase, ...Object.fromEntries(changed) };
}

/** A year adjustment the plan leaves out for its typed amount; one on a Budget Profile isn't. */
function isLeftOut(adjustment: unknown): boolean {
  if (!isRow(adjustment) || !isEmpty(adjustment["budget"])) return false;
  const monthlyExpenses = adjustment["monthlyExpenses"];
  return (
    typeof monthlyExpenses === "number" &&
    yearAdjustmentGap({ monthlyExpenses }, []) === "negative-amount"
  );
}

/** The fields of a scenario's params that read differently, as read. */
function changedParams(params: Row): Row {
  const purchases = params["largePurchases"];
  const adjustments = params["yearAdjustments"];
  const changed = typedAmounts(params);
  if (Array.isArray(purchases)) {
    const read = purchases.map(purchaseAsRead);
    if (read.some((p, i) => p !== purchases[i]))
      changed["largePurchases"] = read;
  }
  if (Array.isArray(adjustments) && adjustments.some(isLeftOut))
    changed["yearAdjustments"] = adjustments.filter((a) => !isLeftOut(a));
  return changed;
}

// Gated on an amount its reader changes: a replay finds none.
export const HELD_RELOCATION_CONVERTER = {
  tables: [SCENARIOS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = [];
    const places: string[] = [];
    for (const row of rowsOf(tables, SCENARIOS)) {
      const params = jsonObject(row["params"]);
      const changed = params ? changedParams(params) : {};
      const fields = Object.keys(changed);
      if (fields.length === 0) continue;
      const id = Number(row["id"]);
      updates.push({
        table: SCENARIOS,
        id,
        set: { params: { ...params, ...changed } },
      });
      places.push(`${SCENARIOS} ${id} params ${fields.join(", ")}`);
    }
    return {
      updates,
      notes: [
        noteWhere(
          "saved Relocation comparisons with amounts outside their limits set to what they are read as",
          places,
        ),
      ],
    };
  },
} as const;
