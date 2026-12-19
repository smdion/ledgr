/** The published mixes tag, live and on restore: a built-in glide path that still holds a mix Ledgr
 *  shipped loses its rows, so it reads the published mix. Any other rows are the household's own
 *  version and stay as stored. */
// No import from migration-converters.ts, which registers this one.
import { asBool } from "./converter-rows";
import type { RowDelete } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";
import {
  holdsMix,
  NEW_MORE_STOCKS_AGES,
  OLD_MORE_STOCKS_MIX,
  presetRowsByAge,
  type ShippedMix,
} from "./v0113-more-stocks-mix";

/** The published mixes tag: the one name to change when it is renumbered. */
export const PUBLISHED_MIXES_TAG = "0047_v0113_published_mixes";

const ROWS = "mc_preset_glide_paths";

/** Each built-in's stored mixes as Ledgr shipped them, in the order US Equities, International
 *  Equities, US Bonds, TIPS, Cash. */
export const SHIPPED_MIXES: Readonly<Record<string, readonly ShippedMix[]>> = {
  aggressive: [
    OLD_MORE_STOCKS_MIX,
    { ...OLD_MORE_STOCKS_MIX, ...NEW_MORE_STOCKS_AGES },
  ],
  default: [
    {
      25: [0.6, 0.3, 0.07, 0.02, 0.01],
      35: [0.57, 0.3, 0.09, 0.03, 0.01],
      45: [0.52, 0.25, 0.15, 0.06, 0.02],
      55: [0.42, 0.21, 0.24, 0.08, 0.05],
      65: [0.4, 0.2, 0.25, 0.09, 0.06],
      75: [0.37, 0.18, 0.27, 0.11, 0.07],
      85: [0.33, 0.17, 0.27, 0.13, 0.1],
    },
  ],
  conservative: [
    {
      25: [0.5, 0.25, 0.15, 0.07, 0.03],
      35: [0.48, 0.24, 0.18, 0.06, 0.04],
      45: [0.42, 0.2, 0.24, 0.09, 0.05],
      55: [0.32, 0.16, 0.3, 0.13, 0.09],
      65: [0.23, 0.12, 0.33, 0.19, 0.13],
      75: [0.13, 0.07, 0.37, 0.25, 0.18],
      85: [0.1, 0.05, 0.35, 0.28, 0.22],
    },
  ],
};

/** The classes the published mixes hold. Fewer stocks holds no TIPS, and is held to the same list
 *  so the three move together. */
const NEEDED = [
  "US Equities",
  "International Equities",
  "US Bonds",
  "International Bonds",
  "TIPS",
];

// Gated on a closed set: a built-in's rows equal a mix Ledgr shipped. They are deleted, so a replay
// finds none and writes nothing. Without every class the published mixes need, nothing moves: the
// stored mix can still run and the published one could not.
export const PUBLISHED_MIXES_CONVERTER = {
  tables: ["mc_presets", ROWS, "asset_class_params"],
  runs: "afterSql",
  rowCounts: { shrinks: [ROWS] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const classes = rowsOf(tables, "asset_class_params");
    const held = classes.filter((c) => asBool(c["is_active"]) !== false);
    const names = new Set(held.map((c) => String(c["name"])));
    const canMove = NEEDED.every((name) => names.has(name));
    const stored = Object.entries(SHIPPED_MIXES)
      .map(([key, mixes]) => ({ byAge: presetRowsByAge(tables, key), mixes }))
      .filter(({ byAge }) => byAge.size > 0);
    const moved = stored.filter(
      ({ byAge, mixes }) => canMove && mixes.some((m) => holdsMix(byAge, m)),
    );
    const rows = moved.flatMap(({ byAge }) => [...byAge.values()]);
    return {
      updates: [],
      deletes: rows.flatMap((at) =>
        [...at.values()].map(({ id }): RowDelete => ({ table: ROWS, id })),
      ),
      notes: [
        `Built-in glide paths now published: ${moved.length}, kept as stored: ${stored.length - moved.length}`,
      ],
    };
  },
} as const;

/** The tag with its converter, as the registry takes it. */
export const PUBLISHED_MIXES_TAG_CONVERTERS = {
  [PUBLISHED_MIXES_TAG]: PUBLISHED_MIXES_CONVERTER,
};
