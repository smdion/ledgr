/** The international history tag, live and on restore: each asset class and correlation still at
 *  the market-history figure the earlier tags wrote takes the one worked out with international stocks
 *  from 1975. A figure set on the install stays as stored. */
// No import from migration-converters.ts, which registers this one.
import type { Row, Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";
import {
  canHold,
  ESTIMATE,
  HISTORY,
  PAIRS as V0114_PAIRS,
} from "./v0114-correlation-source";
import { FIGURES as V0114_FIGURES, holds } from "./v0114-return-source";

const INTL_HISTORY_TAG = "0009_v012_intl_history";

const CLASSES = "asset_class_params";
const TABLE = "asset_class_correlations";

/** The classes whose figures move, and the compounded return and volatility they take. */
const CLASS_FIGURES: Readonly<Record<string, readonly [string, string]>> = {
  "International Equities": ["0.043000", "0.204000"],
  TIPS: ["0.019000", "0.082000"],
};

/** The pairs whose value moves, and the value they take. */
const PAIR_VALUES: readonly (readonly [string, string, number])[] = [
  ["US Equities", "International Equities", 0.67],
  ["US Equities", "TIPS", 0.33],
  ["International Equities", "US Bonds", 0.05],
  ["International Equities", "International Bonds", 0.08],
  ["International Equities", "TIPS", 0.32],
  ["International Equities", "Cash", 0.02],
  ["US Bonds", "TIPS", 0.87],
  ["International Bonds", "TIPS", 0.54],
  ["TIPS", "Cash", 0.2],
];

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

const sixDecimals = (n: number) => n.toFixed(6);
const samePair = (x: string, y: string, a: unknown, b: unknown) =>
  (x === a && y === b) || (x === b && y === a);

/** The history rows of the moved classes: the updates for those still at the earlier figures, and
 *  the ids of those holding other figures. */
function classMoves(tables: Tables) {
  const updates: Update[] = [];
  const kept: unknown[] = [];
  for (const row of rowsOf(tables, CLASSES)) {
    const name = String(row["name"]);
    const now = CLASS_FIGURES[name];
    const old = V0114_FIGURES[name]?.now;
    if (now === undefined || old === undefined) continue;
    if (row["source"] !== HISTORY || row["kind"] !== "compounded") continue;
    if (holds(row["mean_return"], old[0]) && holds(row["std_dev"], old[1]))
      updates.push({
        table: CLASSES,
        id: Number(row["id"]),
        set: { mean_return: now[0], std_dev: now[1] },
      });
    else if (
      !holds(row["mean_return"], now[0]) ||
      !holds(row["std_dev"], now[1])
    )
      kept.push(row["id"]);
  }
  return { updates, kept };
}

/** The history rows of the moved pairs: the new value of those still at the earlier one, and the ids of
 *  those holding another value. All move only if the whole set still fits together. */
function pairMoves(tables: Tables) {
  const names = new Map(
    rowsOf(tables, CLASSES).map((c) => [Number(c["id"]), String(c["name"])]),
  );
  const rows = rowsOf(tables, TABLE);
  const moves = new Map<Row, string>();
  const kept: unknown[] = [];
  for (const r of rows) {
    if (r["source"] !== HISTORY) continue;
    const a = names.get(Number(r["class_a_id"]));
    const b = names.get(Number(r["class_b_id"]));
    const now = PAIR_VALUES.find(([x, y]) => samePair(x, y, a, b));
    const old = V0114_PAIRS.find(([x, y]) => samePair(x, y, a, b));
    if (now === undefined || old === undefined) continue;
    const value = sixDecimals(Number(r["correlation"]));
    if (value === sixDecimals(old[3])) moves.set(r, sixDecimals(now[2]));
    else if (value !== sixDecimals(now[2])) kept.push(r["id"]);
  }
  const fits = canHold(
    [...names.keys()],
    rows.map((r) => ({ ...r, correlation: moves.get(r) ?? r["correlation"] })),
  );
  const updates: Update[] = [...moves].map(([r, correlation]) => ({
    table: TABLE,
    id: Number(r["id"]),
    set: fits ? { correlation } : { source: ESTIMATE },
  }));
  return { updates, kept, fits };
}

const ids = (list: readonly unknown[]) =>
  list.length > 0 ? ` (ids ${list.join(", ")})` : "";

// Gated on the figures: a moved row holds the new ones, and a row the fallback keeps names Ledgr's
// estimate, so a replay writes nothing. Every restore runs it.
export const INTL_HISTORY_CONVERTER = {
  tables: [CLASSES, TABLE],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const classes = classMoves(tables);
    const pairs = pairMoves(tables);
    const notes: string[] = [];
    if (classes.updates.length > 0 || classes.kept.length > 0)
      notes.push(
        `${classes.updates.length} asset classes take market history with international stocks from 1975; ${classes.kept.length} hold other figures and keep them${ids(classes.kept)}`,
      );
    if (pairs.updates.length > 0 || pairs.kept.length > 0)
      notes.push(
        pairs.fits
          ? `${pairs.updates.length} correlations take market history with international stocks from 1975; ${pairs.kept.length} hold other values and keep them${ids(pairs.kept)}`
          : `${pairs.updates.length} correlations keep v0.11.4's values, marked as Ledgr's older estimate: the new ones contradict the other values on this install${ids(pairs.updates.map((u) => u.id))}`,
      );
    return { updates: [...classes.updates, ...pairs.updates], notes };
  },
} as const;

/** The tag's entry in the converter registry. */
export const INTL_HISTORY_TAG_CONVERTERS = {
  [INTL_HISTORY_TAG]: INTL_HISTORY_CONVERTER,
} as const;
