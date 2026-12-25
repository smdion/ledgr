/** Rows for the correlation source tag: the pairs as v0.11.3 and v0.11.4 shipped them, as
 *  literals, and what an install could have changed. Each case says what every pair reads after
 *  it and the international history tag. */
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";

export const HISTORY = "Ledgr, from public market history, 1961 to 2026";
export const ESTIMATE = "Ledgr estimate, unsourced";
export const OWN = "Set on this install";

/** Class ids in no order the converter could lean on, and one class the install added. */
const CLASS_IDS = {
  "US Equities": 4,
  "International Equities": 2,
  "US Bonds": 9,
  TIPS: 7,
  Cash: 3,
  "International Bonds": 12,
  "Invented Real Estate": 20,
};
type ClassName = keyof typeof CLASS_IDS;
export const CLASSES = Object.entries(CLASS_IDS).map(([name, id]) => ({
  id,
  name,
  mean_return: "0.050000",
  std_dev: "0.100000",
}));

export type Pair = {
  id: number;
  class_a_id: number;
  class_b_id: number;
  correlation: string;
  source?: string | null;
};
const pair = (id: number, a: ClassName, b: ClassName, correlation: string) => ({
  id,
  class_a_id: CLASS_IDS[a],
  class_b_id: CLASS_IDS[b],
  correlation,
});

/** The rows as v0.11.3 seeded them. */
export const SHIPPED_BEFORE: readonly Pair[] = [
  pair(1, "US Equities", "International Equities", "0.750000"),
  pair(2, "US Equities", "US Bonds", "-0.100000"),
  pair(3, "US Equities", "TIPS", "0.000000"),
  pair(4, "US Equities", "Cash", "0.000000"),
  pair(5, "International Equities", "US Bonds", "-0.050000"),
  pair(6, "International Equities", "TIPS", "0.050000"),
  pair(7, "International Equities", "Cash", "0.000000"),
  pair(8, "US Bonds", "TIPS", "0.500000"),
  pair(9, "US Bonds", "Cash", "0.300000"),
  pair(10, "TIPS", "Cash", "0.200000"),
  pair(11, "International Bonds", "US Equities", "0.000000"),
  pair(12, "International Bonds", "International Equities", "0.050000"),
  pair(13, "International Bonds", "US Bonds", "0.700000"),
  pair(14, "International Bonds", "TIPS", "0.400000"),
  pair(15, "International Bonds", "Cash", "0.200000"),
];

/** What a pair reads: its value as a number, and its source. */
type Reading = Record<number, [number, string]>;
export const reading = (rows: readonly unknown[]): Reading =>
  Object.fromEntries(
    (rows as Pair[]).map((r) => [
      r.id,
      [Number(r.correlation), r.source ?? "none"],
    ]),
  );

const changed = (rows: readonly Pair[], id: number, change: Partial<Pair>) =>
  rows.map((r) => (r.id === id ? { ...r, ...change } : r));

/** The rows as v0.11.4 shipped them: market history, before international stocks from 1975. */
export const SHIPPED_V0114: readonly Pair[] = (
  [
    "0.750000",
    "0.140000",
    "0.340000",
    "0.020000",
    "-0.080000",
    "0.210000",
    "-0.090000",
    "0.860000",
    "0.260000",
    "0.180000",
    "0.110000",
    "-0.210000",
    "0.680000",
    "0.490000",
    "0.480000",
  ] as const
).map((correlation, i) => ({
  ...SHIPPED_BEFORE[i]!,
  correlation,
  source: HISTORY,
}));

/** Every pair at today's shipped value. */
export const moved: Reading = (() => {
  const file = readSimulationPresetsFile().asset_class_correlations;
  const nameOf = new Map<number, string>(
    Object.entries(CLASS_IDS).map(([name, id]) => [id, name]),
  );
  return Object.fromEntries(
    SHIPPED_BEFORE.map((r) => {
      const names = [nameOf.get(r.class_a_id), nameOf.get(r.class_b_id)];
      const now = file.find(
        (c) => names.includes(c.class_a) && names.includes(c.class_b),
      )!;
      return [r.id, [now.correlation, HISTORY]];
    }),
  );
})();
/** Every pair at the old value, as Ledgr's estimate. */
const held: Reading = Object.fromEntries(
  SHIPPED_BEFORE.map((r) => [r.id, [Number(r.correlation), ESTIMATE]]),
);
/** The pairs the international history tag moves, by id. */
export const MOVED_BY_INTL_HISTORY = [1, 3, 5, 6, 7, 8, 10, 12, 14];
/** Every pair at v0.11.4's value: those the international history tag moves as Ledgr's
 *  estimate, the others as market history. */
export const heldAtV0114: Reading = Object.fromEntries(
  SHIPPED_V0114.map((r) => [
    r.id,
    [
      Number(r.correlation),
      MOVED_BY_INTL_HISTORY.includes(r.id) ? ESTIMATE : HISTORY,
    ],
  ]),
);

export const CASES: readonly (readonly [string, readonly Pair[], Reading])[] = [
  [
    "an install that changed nothing takes every new value",
    SHIPPED_BEFORE,
    moved,
  ],
  [
    "a pair set on the install stays, and the others move",
    changed(SHIPPED_BEFORE, 2, { correlation: "0.250000" }),
    { ...moved, 2: [0.25, OWN] },
  ],
  [
    "a pair the new values contradict keeps the whole set as it was",
    changed(SHIPPED_BEFORE, 2, { correlation: "-0.200000" }),
    { ...held, 2: [-0.2, OWN] },
  ],
  [
    "a pair that fits v0.11.4's values but not today's keeps v0.11.4's, as Ledgr's estimate",
    changed(SHIPPED_BEFORE, 5, { correlation: "-0.200000" }),
    { ...heldAtV0114, 5: [-0.2, OWN] },
  ],
  [
    "a pair stored the other way round moves too",
    changed(SHIPPED_BEFORE, 8, {
      class_a_id: CLASS_IDS.TIPS,
      class_b_id: CLASS_IDS["US Bonds"],
    }),
    moved,
  ],
  [
    "a pair with a class the install added stays",
    [
      ...SHIPPED_BEFORE,
      pair(16, "US Equities", "Invented Real Estate", "0.300000"),
    ],
    { ...moved, 16: [0.3, OWN] },
  ],
  [
    "a deleted pair stays deleted",
    SHIPPED_BEFORE.filter((r) => r.id !== 10),
    Object.fromEntries(Object.entries(moved).filter(([id]) => id !== "10")),
  ],
];
