/** The return source tag, live and on restore: each asset class still at Vanguard's forecast as
 *  Ledgr shipped it takes market history's growth above inflation. A class's own figures stay as
 *  stored and now read as growth above inflation. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const RETURN_SOURCE_TAG = "0008_v0114_return_source";

const CLASSES = "asset_class_params";

const VANGUARD =
  "Vanguard Capital Markets Model, 30-year forecasts, October 31, 2026";
const HISTORY = "Ledgr, from public market history, 1961 to 2026";

/** Each class's compounded return and volatility as Vanguard's forecast shipped it, and market
 *  history's growth above inflation and volatility it takes. */
export const FIGURES: Readonly<
  Record<
    string,
    { old: readonly [string, string]; now: readonly [string, string] }
  >
> = {
  "US Equities": {
    old: ["0.060000", "0.168000"],
    now: ["0.066000", "0.167000"],
  },
  "International Equities": {
    old: ["0.073000", "0.207000"],
    now: ["0.024000", "0.176000"],
  },
  "US Bonds": {
    old: ["0.048000", "0.064000"],
    now: ["0.024000", "0.088000"],
  },
  "International Bonds": {
    old: ["0.044000", "0.054000"],
    now: ["0.016000", "0.055000"],
  },
  TIPS: { old: ["0.037000", "0.051000"], now: ["0.017000", "0.079000"] },
  Cash: { old: ["0.033000", "0.015000"], now: ["0.006000", "0.025000"] },
};

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** A decimal read in either dialect or a backup ("0.060000", "0.06" or 0.06) against a figure, to
 *  the six decimals the column keeps. */
export const holds = (value: unknown, figure: string) =>
  !isEmpty(value) && Number(value).toFixed(6) === figure;

// Gated on the source: a moved row names market history, so a replay skips it. Every restore
// runs it.
export const RETURN_SOURCE_CONVERTER = {
  tables: [CLASSES],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const updates: Update[] = [];
    for (const row of rowsOf(tables, CLASSES)) {
      const figures = FIGURES[String(row["name"])];
      if (
        row["source"] !== VANGUARD ||
        row["kind"] !== "compounded" ||
        figures === undefined ||
        !holds(row["mean_return"], figures.old[0]) ||
        !holds(row["std_dev"], figures.old[1])
      )
        continue;
      const set: Row = {
        mean_return: figures.now[0],
        std_dev: figures.now[1],
        source: HISTORY,
        first_year: 1961,
        last_year: 2026,
      };
      updates.push({ table: CLASSES, id: Number(row["id"]), set });
    }
    if (updates.length === 0) return { updates, notes: [] };
    return {
      updates,
      notes: [
        `${updates.length} asset classes moved from Vanguard's forecast to market history, 1961 to 2026, as growth above inflation`,
      ],
    };
  },
} as const;

/** The tag's entry in the converter registry. */
export const RETURN_SOURCE_TAG_CONVERTERS = {
  [RETURN_SOURCE_TAG]: RETURN_SOURCE_CONVERTER,
} as const;
