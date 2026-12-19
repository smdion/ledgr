/** The asset-class source tag, live and on restore: each class row gets its
 *  kind (and its source at the old shipped figures); the old shipped stock
 *  row takes today's shipped figures. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

/** The asset-class source tag: the one name to change when it is renumbered. */
export const ASSET_CLASS_SOURCE_TAG = "0042_v0113_asset_class_source";

const CLASSES = "asset_class_params";

const ARITHMETIC = "arithmetic";
const UNSOURCED = "Ledgr estimate, unsourced";

/** Each class's mean and volatility as shipped before the tag. */
const OLD_FIGURES: Readonly<Record<string, readonly [number, number]>> = {
  "US Equities": [0.1, 0.16],
  "International Equities": [0.08, 0.17],
  "US Bonds": [0.05, 0.05],
  "International Bonds": [0.045, 0.05],
  TIPS: [0.035, 0.04],
  Cash: [0.03, 0.01],
};

/** The stock row as shipped from the tag. */
const STOCKS = "US Equities";
const SOURCED_STOCKS = {
  mean_return: "0.118547",
  std_dev: "0.194034",
  source:
    "Damodaran, Historical Returns on Stocks, Bonds and Bills (NYU Stern, histretSP), S&P 500 incl. dividends",
  first_year: 1928,
  last_year: 2025,
  kind: ARITHMETIC,
} as const;

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** A decimal read in either dialect or a backup ("0.100000", "0.1" or 0.1)
 *  against a shipped figure, to the six decimals the column keeps. */
const holds = (value: unknown, figure: number) =>
  !isEmpty(value) && Number(value).toFixed(6) === figure.toFixed(6);

// Gated on structure: a row with no kind, the tag's own column. Every row
// it chooses gets a kind, so a replay writes nothing.
export const ASSET_CLASS_SOURCE_CONVERTER = {
  tables: [CLASSES],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const updates: Update[] = [];
    const ownFigures: number[] = [];
    let sourced = 0;
    for (const row of rowsOf(tables, CLASSES)) {
      if (!isEmpty(row["kind"])) continue;
      const id = Number(row["id"]);
      const old = OLD_FIGURES[String(row["name"])];
      const shipped =
        old !== undefined &&
        holds(row["mean_return"], old[0]) &&
        holds(row["std_dev"], old[1]);
      let set: Row = { source: UNSOURCED, kind: ARITHMETIC };
      if (shipped && row["name"] === STOCKS) {
        sourced++;
        set = { ...SOURCED_STOCKS };
      } else if (!shipped) {
        ownFigures.push(id);
        set = { kind: ARITHMETIC };
      }
      updates.push({ table: CLASSES, id, set });
    }
    const named =
      ownFigures.length > 0 ? ` (ids ${ownFigures.join(", ")})` : "";
    return {
      updates,
      notes: [
        `${updates.length} asset classes given a kind, ${sourced} stock row re-sourced; ${ownFigures.length} hold figures other than the old shipped ones and keep them with no source${named}`,
      ],
    };
  },
} as const;

/** The tag's entry in the converter registry. */
export const ASSET_CLASS_SOURCE_TAG_CONVERTERS = {
  [ASSET_CLASS_SOURCE_TAG]: ASSET_CLASS_SOURCE_CONVERTER,
} as const;
