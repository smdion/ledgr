/** A saved lump sum with no owner, account or tax side gains each as the plan reads it without:
 *  no owner name, no account, and the Traditional side. */
// No import from migration-converters.ts, which registers this one.
import { isRow, jsonArray, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const SETS = "projection_overrides";
/** The sets whose years hold lump sums; the Brokerage page's planned events are lump sums. */
const YEAR_SETS: readonly unknown[] = ["accumulation", "decumulation"];
const EVENT_SET = "brokerage";

/** The keys a lump sum lacks, as the plan reads it without them; a save (saved-override-store.ts)
 *  adds the same ones. An owner id goes only beside an account id: null there means joint, and
 *  nothing reads it without one. */
export function missingKeys(lumpSum: Row, side: "traditional" | ""): Row {
  const lacks = (key: string) => lumpSum[key] === undefined;
  const id = lumpSum["targetPerformanceAccountId"];
  return {
    ...(lacks("taxType") && { taxType: side }),
    ...(lacks("targetOwnerName") && { targetOwnerName: "" }),
    ...(lacks("targetPerformanceAccountId") && {
      targetPerformanceAccountId: null,
    }),
    ...(typeof id === "number" &&
      lacks("targetOwnerPersonId") && { targetOwnerPersonId: null }),
  };
}

// Gated on a missing key, never on a value: one that is there but can't be read stays as it is,
// for giving it a value would put back money the plan leaves out today.
export const LUMP_SUM_SHAPE_CONVERTER = {
  tables: [SETS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    let filled = 0;
    const whole = (lumpSum: unknown, side: "traditional" | "") => {
      if (!isRow(lumpSum) || typeof lumpSum["targetAccount"] !== "string")
        return lumpSum;
      const missing = missingKeys(lumpSum, side);
      if (Object.keys(missing).length === 0) return lumpSum;
      filled++;
      return { ...lumpSum, ...missing };
    };
    const updates = rowsOf(tables, SETS).flatMap((set): Update[] => {
      const items = jsonArray(set["overrides"]);
      if (!items) return [];
      const before = filled;
      const next = items.map((item) => {
        if (set["override_type"] === EVENT_SET) return whole(item, "");
        if (!YEAR_SETS.includes(set["override_type"]) || !isRow(item))
          return item;
        const lumpSums = item["lumpSums"];
        if (!Array.isArray(lumpSums)) return item;
        return {
          ...item,
          lumpSums: lumpSums.map((l: unknown) => whole(l, "traditional")),
        };
      });
      return filled === before
        ? []
        : [{ table: SETS, id: Number(set["id"]), set: { overrides: next } }];
    });
    return {
      updates,
      notes: [
        `${filled} saved lump sums gained the owner, account or tax side they were saved without`,
      ],
    };
  },
} as const;
