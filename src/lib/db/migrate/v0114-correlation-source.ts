/** The correlation source tag, live and on restore: each correlation still at Ledgr's old
 *  estimate takes the one worked out from public market history, and every row is marked with
 *  where its value comes from. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const CORRELATION_SOURCE_TAG = "0007_v0114_correlation_source";

const TABLE = "asset_class_correlations";
const CLASSES = "asset_class_params";

export const HISTORY = "Ledgr, from public market history, 1961 to 2026";
export const ESTIMATE = "Ledgr estimate, unsourced";
const OWN = "Set on this install";

/** Each pair's value as shipped before the tag, and from it. */
export const PAIRS: readonly (readonly [string, string, number, number])[] = [
  ["US Equities", "International Equities", 0.75, 0.75],
  ["US Equities", "US Bonds", -0.1, 0.14],
  ["US Equities", "International Bonds", 0, 0.11],
  ["US Equities", "TIPS", 0, 0.34],
  ["US Equities", "Cash", 0, 0.02],
  ["International Equities", "US Bonds", -0.05, -0.08],
  ["International Equities", "International Bonds", 0.05, -0.21],
  ["International Equities", "TIPS", 0.05, 0.21],
  ["International Equities", "Cash", 0, -0.09],
  ["US Bonds", "International Bonds", 0.7, 0.68],
  ["US Bonds", "TIPS", 0.5, 0.86],
  ["US Bonds", "Cash", 0.3, 0.26],
  ["International Bonds", "TIPS", 0.4, 0.49],
  ["International Bonds", "Cash", 0.2, 0.48],
  ["TIPS", "Cash", 0.2, 0.18],
];

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

const sixDecimals = (n: number) => n.toFixed(6);

/** Whether some set of returns can have these correlations: the matrix is positive definite.
 *  As the Simulation reads the rows: the highest id wins, a class with itself is 1, and a pair
 *  with no row is 0. */
export function canHold(ids: readonly number[], rows: readonly Row[]): boolean {
  const at = new Map(ids.map((id, i) => [id, i]));
  const m = ids.map((_, i) => ids.map((_, j) => Number(i === j)));
  for (const r of rows.toSorted((a, b) => Number(a["id"]) - Number(b["id"]))) {
    const i = at.get(Number(r["class_a_id"]));
    const j = at.get(Number(r["class_b_id"]));
    if (i === undefined || j === undefined || i === j) continue;
    m[i]![j] = m[j]![i] = Number(r["correlation"]);
  }
  const factor = ids.map(() => ids.map(() => 0));
  for (let i = 0; i < ids.length; i++)
    for (let j = 0; j <= i; j++) {
      let rest = m[i]![j]!;
      for (let k = 0; k < j; k++) rest -= factor[i]![k]! * factor[j]![k]!;
      if (i !== j) factor[i]![j] = rest / factor[j]![j]!;
      else if (rest > 1e-9) factor[i]![i] = Math.sqrt(rest);
      else return false;
    }
  return true;
}

// Gated on structure: a row with no source, the tag's own column. Every such row gets one, so a
// replay writes nothing.
export const CORRELATION_SOURCE_CONVERTER = {
  tables: [TABLE, CLASSES],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const names = new Map(
      rowsOf(tables, CLASSES).map((c) => [Number(c["id"]), String(c["name"])]),
    );
    const rows = rowsOf(tables, TABLE);
    const pending = rows.filter((r) => isEmpty(r["source"]));
    /** The new value of a row still at the old estimate. */
    const moves = new Map<Row, string>();
    for (const r of pending) {
      const a = names.get(Number(r["class_a_id"]));
      const b = names.get(Number(r["class_b_id"]));
      const pair = PAIRS.find(
        ([x, y]) => (x === a && y === b) || (x === b && y === a),
      );
      if (
        pair &&
        !isEmpty(r["correlation"]) &&
        sixDecimals(Number(r["correlation"])) === sixDecimals(pair[2])
      )
        moves.set(r, sixDecimals(pair[3]));
    }
    const fits = canHold(
      [...names.keys()],
      rows.map((r) => ({
        ...r,
        correlation: moves.get(r) ?? r["correlation"],
      })),
    );
    const updates: Update[] = pending.map((r) => {
      const correlation = moves.get(r);
      let set: Row = { source: OWN };
      if (correlation !== undefined)
        set = fits ? { correlation, source: HISTORY } : { source: ESTIMATE };
      return { table: TABLE, id: Number(r["id"]), set };
    });
    if (updates.length === 0) return { updates, notes: [] };
    const own = pending.filter((r) => !moves.has(r)).map((r) => r["id"]);
    const named = own.length > 0 ? ` (ids ${own.join(", ")})` : "";
    return {
      updates,
      notes: [
        fits
          ? `${moves.size} correlations now come from market history; ${own.length} hold their own values and keep them${named}`
          : `every correlation keeps its value: the new ones contradict the ${own.length} set on this install${named}`,
      ],
    };
  },
} as const;

/** The tag's entry in the converter registry. */
export const CORRELATION_SOURCE_TAG_CONVERTERS = {
  [CORRELATION_SOURCE_TAG]: CORRELATION_SOURCE_CONVERTER,
} as const;
