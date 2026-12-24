/** Rows for the correlation source tag: the pairs as v0.11.3 shipped them, as literals, and what
 *  an install could have changed. Each case says what every pair reads after the tag. */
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

/** Every pair at today's shipped value. */
const moved: Reading = (() => {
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
