/** The Vanguard returns tag, live and on restore: each asset class still holding a return and
 *  volatility Ledgr wrote takes Vanguard's 30-year forecast, stored as published (compounded). */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

/** The Vanguard returns tag: the one name to change when it is renumbered. */
export const VANGUARD_RETURNS_TAG = "0048_v0113_vanguard_returns";

const CLASSES = "asset_class_params";

const UNSOURCED = "Ledgr estimate, unsourced";
const DAMODARAN =
  "Damodaran, Historical Returns on Stocks, Bonds and Bills (NYU Stern, histretSP), S&P 500 incl. dividends";
/** The sources Ledgr wrote before the tag: false on a row that holds any other figure. */
const LEDGR_SOURCES: ReadonlySet<unknown> = new Set([UNSOURCED, DAMODARAN]);

const VANGUARD =
  "Vanguard Capital Markets Model, 30-year forecasts, October 31, 2026";

/** Each class's mean and volatility as tag 0042 leaves them, and the forecast it takes. */
const FIGURES: Readonly<
  Record<
    string,
    { old: readonly [string, string]; now: readonly [string, string] }
  >
> = {
  "US Equities": {
    old: ["0.118547", "0.194034"],
    now: ["0.060000", "0.168000"],
  },
  "International Equities": {
    old: ["0.080000", "0.170000"],
    now: ["0.073000", "0.207000"],
  },
  "US Bonds": {
    old: ["0.050000", "0.050000"],
    now: ["0.048000", "0.064000"],
  },
  "International Bonds": {
    old: ["0.045000", "0.050000"],
    now: ["0.044000", "0.054000"],
  },
  TIPS: { old: ["0.035000", "0.040000"], now: ["0.037000", "0.051000"] },
  Cash: { old: ["0.030000", "0.010000"], now: ["0.033000", "0.015000"] },
};

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** A decimal read in either dialect or a backup ("0.100000", "0.1" or 0.1) against a figure, to
 *  the six decimals the column keeps. */
const holds = (value: unknown, figure: string) =>
  !isEmpty(value) && Number(value).toFixed(6) === figure;

// Gated on the kind: a moved row is compounded, so a replay skips it. Every restore runs it.
export const VANGUARD_RETURNS_CONVERTER = {
  tables: [CLASSES],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const updates: Update[] = [];
    const ownFigures: number[] = [];
    let moved = 0;
    for (const row of rowsOf(tables, CLASSES)) {
      if (row["kind"] !== "arithmetic") continue;
      const id = Number(row["id"]);
      const figures = FIGURES[String(row["name"])];
      if (
        figures !== undefined &&
        holds(row["mean_return"], figures.old[0]) &&
        holds(row["std_dev"], figures.old[1])
      ) {
        moved++;
        const set: Row = {
          mean_return: figures.now[0],
          std_dev: figures.now[1],
          source: VANGUARD,
          first_year: null,
          last_year: null,
          kind: "compounded",
        };
        updates.push({ table: CLASSES, id, set });
        continue;
      }
      ownFigures.push(id);
      if (LEDGR_SOURCES.has(row["source"]))
        updates.push({
          table: CLASSES,
          id,
          set: { source: null, first_year: null, last_year: null },
        });
    }
    const named =
      ownFigures.length > 0 ? ` (ids ${ownFigures.join(", ")})` : "";
    return {
      updates,
      notes: [
        `${moved} asset classes moved to Vanguard's 30-year forecasts; ${ownFigures.length} hold their own figures and keep them${named}`,
      ],
    };
  },
} as const;

/** The tag's entry in the converter registry. */
export const VANGUARD_RETURNS_TAG_CONVERTERS = {
  [VANGUARD_RETURNS_TAG]: VANGUARD_RETURNS_CONVERTER,
} as const;
