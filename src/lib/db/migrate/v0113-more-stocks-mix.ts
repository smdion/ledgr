/** The More stocks mix tag, live and on restore: the built-in More stocks glide path (stored key
 *  `aggressive`) takes its new rows at 65, 75 and 85 while it holds exactly the mix Ledgr shipped
 *  before. Any other mix is the household's own edit and stays as stored. */
// No import from migration-converters.ts, which registers this one.
import type { Row } from "./converter-rows";
import type { RowUpdate } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";

/** The More stocks mix tag. */
export const MORE_STOCKS_MIX_TAG = "0041_v0113_more_stocks_mix";

const PRESET_KEY = "aggressive";
const ROWS = "mc_preset_glide_paths";
/** The classes of both mixes, in the order of each age's shares. */
const CLASSES = [
  "US Equities",
  "International Equities",
  "US Bonds",
  "TIPS",
  "Cash",
] as const;

/** The mix Ledgr shipped before this tag, by age. */
export const OLD_MORE_STOCKS_MIX: Readonly<Record<number, readonly number[]>> =
  {
    25: [0.66, 0.29, 0.04, 0.01, 0],
    35: [0.62, 0.3, 0.06, 0.01, 0.01],
    45: [0.57, 0.28, 0.1, 0.03, 0.02],
    55: [0.48, 0.25, 0.17, 0.06, 0.04],
    65: [0.38, 0.2, 0.25, 0.1, 0.07],
    75: [0.28, 0.15, 0.3, 0.16, 0.11],
    85: [0.23, 0.12, 0.3, 0.2, 0.15],
  };

/** The shares this tag writes, at the only ages it changes. */
export const NEW_MORE_STOCKS_AGES: Readonly<Record<number, readonly number[]>> =
  {
    65: [0.41, 0.21, 0.23, 0.09, 0.06],
    75: [0.38, 0.19, 0.26, 0.1, 0.07],
    85: [0.35, 0.17, 0.27, 0.12, 0.09],
  };

/** A share as the allocation column holds it (6 decimals), the precision Settings compares at. */
const stored = (share: unknown) => Number(share).toFixed(6);

/** One preset's rows by age, then class name: each row's id and stored share. */
type RowsByAge = Map<number, Map<string, { id: number; share: string }>>;

function byAgeAndClass(
  rows: readonly Row[],
  className: (id: unknown) => string,
) {
  const byAge: RowsByAge = new Map();
  for (const r of rows) {
    const at = byAge.get(Number(r["age"])) ?? new Map();
    at.set(className(r["asset_class_id"]), {
      id: Number(r["id"]),
      share: stored(r["allocation"]),
    });
    byAge.set(Number(r["age"]), at);
  }
  return byAge;
}

/** A built-in mix Ledgr shipped, by age, its shares in CLASSES order. */
export type ShippedMix = Readonly<Record<number, readonly number[]>>;

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** The rows stored for a built-in preset, by age and class name. */
export function presetRowsByAge(tables: Tables, key: string) {
  const preset = rowsOf(tables, "mc_presets").find((p) => p["key"] === key);
  const rows = preset
    ? rowsOf(tables, ROWS).filter((r) => r["preset_id"] === preset["id"])
    : [];
  const names = new Map(
    rowsOf(tables, "asset_class_params").map((c) => [
      String(c["id"]),
      String(c["name"]),
    ]),
  );
  return byAgeAndClass(
    rows,
    (id) => names.get(String(id)) ?? `asset class ${String(id)}`,
  );
}

/** Whether the rows hold exactly a shipped mix: the same ages, and at each age every class at the
 *  same share to 6 decimals, a class with no row counting as 0%. */
export function holdsMix(byAge: RowsByAge, mix: ShippedMix) {
  const ages = Object.keys(mix).map(Number);
  if (byAge.size !== ages.length) return false;
  const zero = stored(0);
  return ages.every((age) => {
    const at = byAge.get(age);
    if (!at) return false;
    const expected = new Map<string, string>(
      CLASSES.map((c, i) => [c, stored(mix[age]![i])]),
    );
    for (const name of new Set([...at.keys(), ...expected.keys()]))
      if ((at.get(name)?.share ?? zero) !== (expected.get(name) ?? zero))
        return false;
    return true;
  });
}

// Gated on a closed set: the preset's rows equal the old shipped mix. Once rewritten they hold
// the new mix, so a replay writes nothing. Every restore runs it, so a later backup whose
// household typed the old mix exactly converts too.
export const MORE_STOCKS_MIX_CONVERTER = {
  tables: ["mc_presets", ROWS, "asset_class_params"],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const byAge = presetRowsByAge(tables, PRESET_KEY);
    if (!holdsMix(byAge, OLD_MORE_STOCKS_MIX))
      return {
        updates: [],
        notes: [
          `More stocks glide path rows changed: 0 (${byAge.size === 0 ? "none stored" : "not the old shipped mix"})`,
        ],
      };

    // The old mix holds every class above 0% at these ages, so each has its row.
    const updates: RowUpdate[] = Object.entries(NEW_MORE_STOCKS_AGES).flatMap(
      ([age, shares]) =>
        [...(byAge.get(Number(age)) ?? [])].flatMap(([name, row]) => {
          const i = CLASSES.findIndex((c) => c === name);
          return i < 0
            ? []
            : [
                {
                  table: ROWS,
                  id: row.id,
                  set: { allocation: stored(shares[i]) },
                },
              ];
        }),
    );
    return {
      updates,
      notes: [`More stocks glide path rows changed: ${updates.length}`],
    };
  },
} as const;
