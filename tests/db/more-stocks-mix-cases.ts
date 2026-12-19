/**
 * Invented installs for the More stocks mix tag: the shipped asset classes and presets, the More
 * stocks (`aggressive`) rows as Ledgr shipped them before the tag, and households' own edits of
 * them. Shares are written here by hand, not read from the converter.
 */
export { MORE_STOCKS_MIX_TAG as TAG } from "@/lib/db/migrate/v0113-more-stocks-mix";

type Row = Record<string, unknown>;

/** The shipped classes, International Bonds among them with no share in any built-in mix. */
export const CLASSES = [
  "US Equities",
  "International Equities",
  "US Bonds",
  "International Bonds",
  "TIPS",
  "Cash",
].map((name, i) => ({ id: i + 1, name }));

export const PRESETS = [
  { id: 1, key: "aggressive" },
  { id: 2, key: "default" },
  { id: 3, key: "conservative" },
];
const MORE_STOCKS = 1;

/** A mix by age: age → class name → share. */
export type Mix = Record<number, Record<string, number>>;

/** US Equities, International Equities, US Bonds, TIPS and Cash at one age. */
const at = (
  us: number,
  intl: number,
  bonds: number,
  tips: number,
  cash: number,
) => ({
  "US Equities": us,
  "International Equities": intl,
  "US Bonds": bonds,
  TIPS: tips,
  Cash: cash,
});

/** More stocks as Ledgr shipped it before the tag. */
export const OLD_MIX: Mix = {
  25: at(0.66, 0.29, 0.04, 0.01, 0),
  35: at(0.62, 0.3, 0.06, 0.01, 0.01),
  45: at(0.57, 0.28, 0.1, 0.03, 0.02),
  55: at(0.48, 0.25, 0.17, 0.06, 0.04),
  65: at(0.38, 0.2, 0.25, 0.1, 0.07),
  75: at(0.28, 0.15, 0.3, 0.16, 0.11),
  85: at(0.23, 0.12, 0.3, 0.2, 0.15),
};

/** More stocks as the tag leaves it. */
export const NEW_MIX: Mix = {
  ...OLD_MIX,
  65: at(0.41, 0.21, 0.23, 0.09, 0.06),
  75: at(0.38, 0.19, 0.26, 0.1, 0.07),
  85: at(0.35, 0.17, 0.27, 0.12, 0.09),
};

/** Balanced as Ledgr shipped it then; the tag never changes it. */
export const BALANCED: Mix = {
  25: at(0.6, 0.3, 0.07, 0.02, 0.01),
  35: at(0.57, 0.3, 0.09, 0.03, 0.01),
  45: at(0.52, 0.25, 0.15, 0.06, 0.02),
  55: at(0.42, 0.21, 0.24, 0.08, 0.05),
  65: at(0.4, 0.2, 0.25, 0.09, 0.06),
  75: at(0.37, 0.18, 0.27, 0.11, 0.07),
  85: at(0.33, 0.17, 0.27, 0.13, 0.1),
};

/** Fewer stocks as Ledgr shipped it then. */
export const FEWER: Mix = {
  25: at(0.5, 0.25, 0.15, 0.07, 0.03),
  35: at(0.48, 0.24, 0.18, 0.06, 0.04),
  45: at(0.42, 0.2, 0.24, 0.09, 0.05),
  55: at(0.32, 0.16, 0.3, 0.13, 0.09),
  65: at(0.23, 0.12, 0.33, 0.19, 0.13),
  75: at(0.13, 0.07, 0.37, 0.25, 0.18),
  85: at(0.1, 0.05, 0.35, 0.28, 0.22),
};

/** One preset's rows (ids from `firstId`): every class the mix names, and with `everyClass` also
 *  each class it leaves out at 0%, as a Settings save stores them. `text`: the allocation as the
 *  column's 6-decimal text (PostgreSQL, a backup); else a number. */
export function presetRows(
  presetId: number,
  mix: Mix,
  options: { firstId?: number; everyClass?: boolean; text?: boolean } = {},
): Row[] {
  const { firstId = 1, everyClass = false, text = true } = options;
  const rows: Row[] = [];
  for (const [age, shares] of Object.entries(mix))
    for (const c of CLASSES) {
      const share = shares[c.name];
      if (share === undefined && !everyClass) continue;
      rows.push({
        id: firstId + rows.length,
        preset_id: presetId,
        age: Number(age),
        asset_class_id: c.id,
        allocation: text ? (share ?? 0).toFixed(6) : (share ?? 0),
      });
    }
  return rows;
}

/** A backup's preset tables: More stocks holding `more`, Balanced as shipped. */
export function presetTables(
  more: Mix,
  options: { everyClass?: boolean; text?: boolean } = {},
): Record<string, Row[]> {
  const moreRows = presetRows(MORE_STOCKS, more, options);
  return {
    asset_class_params: CLASSES.map((c) => ({ ...c })),
    mc_presets: PRESETS.map((p) => ({ ...p })),
    mc_preset_glide_paths: [
      ...moreRows,
      ...presetRows(2, BALANCED, { ...options, firstId: moreRows.length + 1 }),
    ],
  };
}

/** A mix with one age's shares changed. */
const editedAt = (age: number, shares: Record<string, number>): Mix => ({
  ...OLD_MIX,
  [age]: { ...OLD_MIX[age], ...shares },
});

/** Households' own More stocks mixes: each stays as stored. */
export const EDITED: [string, Mix][] = [
  [
    "one share moved a point at 45",
    editedAt(45, { "US Equities": 0.58, "International Equities": 0.27 }),
  ],
  [
    "a share off by less than a point at 85",
    editedAt(85, { "US Equities": 0.2301, Cash: 0.1499 }),
  ],
  ["an age added at 95", { ...OLD_MIX, 95: at(0.2, 0.1, 0.3, 0.2, 0.2) }],
  [
    "an age removed",
    Object.fromEntries(Object.entries(OLD_MIX).filter(([age]) => age !== "85")),
  ],
  [
    "International Bonds given a share at 65",
    editedAt(65, { "US Bonds": 0.2, "International Bonds": 0.05 }),
  ],
];

/** A mix as stored rows read back: age → class name → share, 0% rows left out. */
export function storedMix(rows: readonly Row[], presetId = MORE_STOCKS): Mix {
  const names = new Map(CLASSES.map((c) => [c.id, c.name]));
  const mix: Mix = {};
  for (const r of rows)
    if (r["preset_id"] === presetId && Number(r["allocation"]) !== 0)
      mix[Number(r["age"])] = {
        ...mix[Number(r["age"])],
        [names.get(Number(r["asset_class_id"]))!]: Number(r["allocation"]),
      };
  return mix;
}

/** A mix with its 0% shares left out, to compare with `storedMix`. */
export const withoutZeros = (mix: Mix): Mix =>
  Object.fromEntries(
    Object.entries(mix).map(([age, shares]) => [
      age,
      Object.fromEntries(Object.entries(shares).filter(([, s]) => s !== 0)),
    ]),
  );
