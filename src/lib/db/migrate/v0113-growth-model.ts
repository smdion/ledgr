/** The growth-model tag, live and on restore: the household's saved Simulation preset, its
 *  Benchmarks mix and its Custom rows become each Retirement Profile's glide path key and Custom
 *  rows. A typed mix no profile takes is not carried over, and the startup log counts it. */
// No import from migration-converters.ts, which registers this one.
import { isRow, parsedJson, type Row } from "./converter-rows";
import type { RowDelete, RowInsert, RowUpdate } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";

/** The growth-model tag. */
export const GROWTH_MODEL_TAG = "0035_v0113_growth_model";

/** The app settings the tag retires: deleted once converted, and refused by a setting write. */
export const GROWTH_MODEL_RETIRED_KEYS = [
  "simulation_preset",
  "simulation_return_centre",
  "current_glide_path",
] as const;

const PRESET_KEY = "simulation_preset";
const BENCHMARKS_KEY = "current_glide_path";
const ALLOCATIONS = "glide_path_allocations";
const PROFILE_ROWS = "retirement_profile_glide_paths";
const NAMED_PRESETS = ["aggressive", "default", "conservative"] as const;

/** Shares closer than this (0.1 point) are the same mix. */
const SAME_MIX_TOLERANCE = 0.001;
/** A mix's ages must each add up to 100% within this (as the Benchmarks save checked). */
const SUM_TOLERANCE = 0.005;

/** A glide path by age: asset class id → share. */
type Mix = { age: number; allocations: Record<string, number> }[];

/** The shipped rule's line at retirement age 65, as Ledgr itself wrote it into an empty return
 *  rate table: 10% from age 0, then 0.1 point lower each year from 21 to 5.5% at 65. A table
 *  equal to it becomes the rule (empty); any other table is someone's and stays. */
const SEEDED_RATES = [
  { age: 0, rate: "0.100000" },
  ...Array.from({ length: 45 }, (_, i) => ({
    age: 21 + i,
    rate: ((99 - i) / 1000).toFixed(6),
  })),
];

function isSeededTable(rows: readonly Row[]): boolean {
  const sorted = [...rows].sort((a, b) => Number(a["age"]) - Number(b["age"]));
  return (
    sorted.length === SEEDED_RATES.length &&
    sorted.every((r, i) => {
      const seeded = SEEDED_RATES[i];
      return (
        Number(r["age"]) === seeded?.age &&
        Number(r["rate_of_return"]).toFixed(6) === seeded.rate
      );
    })
  );
}

/** A stored setting's value: JSON text on SQLite, the value on PostgreSQL and in a backup. Only
 *  text that opens like JSON is parsed, so a plain string stays as it is. */
function settingValue(row: Row | undefined): unknown {
  const stored = row?.["value"];
  const opensLikeJson = typeof stored === "string" && /^["[{]/.test(stored);
  const parsed = opensLikeJson ? parsedJson(stored) : undefined;
  return parsed === undefined ? stored : parsed;
}

const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** The mix a stored Benchmarks value holds, or null when it is not a mix of ages with shares
 *  that add up to 100%. */
function readMix(value: unknown): Mix | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const mix: Mix = [];
  const entries: readonly unknown[] = value;
  for (const entry of entries) {
    if (!isRow(entry) || !isRow(entry["allocations"])) return null;
    const age = entry["age"];
    if (!finite(age) || !Number.isInteger(age)) return null;
    const allocations: Record<string, number> = {};
    for (const [id, share] of Object.entries(entry["allocations"])) {
      if (!/^\d+$/.test(id) || !finite(share)) return null;
      allocations[id] = share;
    }
    const sum = Object.values(allocations).reduce((s, v) => s + v, 0);
    if (Math.abs(sum - 1) > SUM_TOLERANCE) return null;
    mix.push({ age, allocations });
  }
  if (new Set(mix.map((m) => m.age)).size !== mix.length) return null;
  return mix.sort((a, b) => a.age - b.age);
}

/** Table rows (age, class, allocation) as a mix by age; null for none. A row with an
 *  allocation that is not a number is left out. */
function mixFromRows(rows: readonly Row[]): Mix | null {
  const byAge = new Map<number, Record<string, number>>();
  for (const r of rows) {
    const age = Number(r["age"]);
    const share = Number(r["allocation"]);
    if (!Number.isInteger(age) || !Number.isFinite(share)) continue;
    byAge.set(age, { ...byAge.get(age), [String(r["asset_class_id"])]: share });
  }
  if (byAge.size === 0) return null;
  return [...byAge.entries()]
    .sort(([a], [b]) => a - b)
    .map(([age, allocations]) => ({ age, allocations }));
}

/** The shares at `age`: the nearest end outside the waypoints, a straight line between them. */
function sharesAt(mix: Mix, age: number): Record<string, number> {
  const first = mix[0]!;
  const last = mix[mix.length - 1]!;
  if (age <= first.age) return first.allocations;
  if (age >= last.age) return last.allocations;
  const upperAt = mix.findIndex((m) => m.age >= age);
  const lower = mix[upperAt - 1]!;
  const upper = mix[upperAt]!;
  const t = (age - lower.age) / (upper.age - lower.age);
  const ids = new Set([
    ...Object.keys(lower.allocations),
    ...Object.keys(upper.allocations),
  ]);
  return Object.fromEntries(
    [...ids].map((id) => {
      const from = lower.allocations[id] ?? 0;
      return [id, from + t * ((upper.allocations[id] ?? 0) - from)];
    }),
  );
}

/** Whether two mixes agree, per class, within 0.1 point at every waypoint age of either. */
function sameMix(a: Mix, b: Mix): boolean {
  const ages = new Set([...a, ...b].map((m) => m.age));
  for (const age of ages) {
    const x = sharesAt(a, age);
    const y = sharesAt(b, age);
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)]))
      if (Math.abs((x[id] ?? 0) - (y[id] ?? 0)) > SAME_MIX_TOLERANCE)
        return false;
  }
  return true;
}

/** The mix a named preset holds in `mc_preset_glide_paths`. */
function presetMix(tables: Tables, key: string): Mix | null {
  const preset = rowsOf(tables, "mc_presets").find((p) => p["key"] === key);
  if (!preset) return null;
  return mixFromRows(
    rowsOf(tables, "mc_preset_glide_paths").filter(
      (r) => r["preset_id"] === preset["id"],
    ),
  );
}

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** The preset the Simulation ran, as the page read it: a saved key from the closed set, else
 *  Default. `isKnown` is false for a saved value this version does not have. */
function savedPreset(setting: Row | undefined) {
  if (!setting) return { key: "default", isKnown: true };
  const value = settingValue(setting);
  const known = [...NAMED_PRESETS, "custom"].find((k) => k === value);
  return { key: known ?? "default", isKnown: known !== undefined };
}

/** The glide path key a profile takes, and a log line when it isn't the saved preset. The log
 *  says what happened and never quotes a stored value. */
function profileChoice(
  preset: ReturnType<typeof savedPreset>,
  customRows: Mix | null,
): { glidePath: string; copyRows: boolean; fellBack: string[] } {
  const fallBack = (why: string) => ({
    glidePath: "default",
    copyRows: false,
    fellBack: [`Saved Simulation preset ${why}: Balanced is used`],
  });
  if (!preset.isKnown) return fallBack("not known");
  if (preset.key === "custom")
    return customRows
      ? { glidePath: "custom", copyRows: true, fellBack: [] }
      : fallBack("has no rows");
  return { glidePath: preset.key, copyRows: false, fellBack: [] };
}

/** What the profile's own mix is after the conversion, for comparing the Benchmarks mix. */
function takenMix(
  tables: Tables,
  choice: ReturnType<typeof profileChoice>,
  customRows: Mix | null,
): Mix | null {
  return choice.copyRows ? customRows : presetMix(tables, choice.glidePath);
}

// Gated on structure: a retired setting, a glide_path_allocations row or a table equal to the
// seeded line. All are deleted, so a replay writes nothing. Nothing writes them again.
export const GROWTH_MODEL_CONVERTER = {
  tables: [
    "app_settings",
    ALLOCATIONS,
    "retirement_profiles",
    "mc_presets",
    "mc_preset_glide_paths",
    "return_rate_table",
  ],
  runs: "afterSql",
  rowCounts: {
    grows: [PROFILE_ROWS],
    shrinks: ["app_settings", ALLOCATIONS, "return_rate_table"],
  },
  convert: (tables: Tables) => {
    const settings = rowsOf(tables, "app_settings");
    const retired: readonly string[] = GROWTH_MODEL_RETIRED_KEYS;
    const retiredRows = settings.filter((s) =>
      retired.includes(String(s["key"])),
    );
    const allocationRows = rowsOf(tables, ALLOCATIONS);
    const rateRows = rowsOf(tables, "return_rate_table");
    const seeded = isSeededTable(rateRows) ? rateRows : [];
    if (
      retiredRows.length === 0 &&
      allocationRows.length === 0 &&
      seeded.length === 0
    )
      return { updates: [], notes: [] };

    const byKey = (key: string) => retiredRows.find((s) => s["key"] === key);
    const preset = savedPreset(byKey(PRESET_KEY));
    const customRows = mixFromRows(allocationRows);
    const choice = profileChoice(preset, customRows);
    const profiles = rowsOf(tables, "retirement_profiles").sort(
      (a, b) => Number(a["id"]) - Number(b["id"]),
    );
    const anyProfile = profiles.length > 0;

    /** What no profile takes, named for the log. */
    const notCarried: string[] = [];
    if (customRows && (!choice.copyRows || !anyProfile))
      notCarried.push("Custom rows");
    // With no profile, nothing holds a named non-default preset.
    if (!anyProfile && preset.key !== "default" && preset.key !== "custom")
      notCarried.push("Simulation preset");
    const benchmarks = byKey(BENCHMARKS_KEY);
    if (benchmarks) {
      const mix = readMix(settingValue(benchmarks));
      const taken = takenMix(tables, choice, customRows);
      if (!mix) notCarried.push("unreadable Benchmarks target");
      else if (!taken || !sameMix(mix, taken))
        notCarried.push("Benchmarks target");
    }

    const updates: RowUpdate[] = [];
    const inserts: RowInsert[] = [];
    if (choice.glidePath !== "default")
      for (const p of profiles) {
        updates.push({
          table: "retirement_profiles",
          id: Number(p["id"]),
          set: { glide_path: choice.glidePath },
        });
        if (choice.copyRows && customRows)
          for (const r of allocationRows)
            inserts.push({
              table: PROFILE_ROWS,
              row: {
                profile_id: Number(p["id"]),
                age: r["age"],
                asset_class_id: r["asset_class_id"],
                allocation: r["allocation"],
              },
            });
      }

    const deletes: RowDelete[] = [
      ...retiredRows.map((s) => ({
        table: "app_settings",
        id: Number(s["id"]),
      })),
      ...allocationRows.map((r) => ({
        table: ALLOCATIONS,
        id: Number(r["id"]),
      })),
      ...seeded.map((r) => ({
        table: "return_rate_table",
        id: Number(r["id"]),
      })),
    ];

    const named = notCarried.length > 0 ? ` (${notCarried.join(", ")})` : "";
    return {
      updates,
      inserts,
      deletes,
      notes: [
        `Retirement profiles given a glide path: ${choice.glidePath === "default" ? 0 : profiles.length}; Custom rows copied: ${inserts.length}`,
        `mixes not carried over: ${notCarried.length}${named}; retired settings deleted: ${retiredRows.length}, glide_path_allocations rows removed: ${allocationRows.length}, seeded growth rate rows cleared: ${seeded.length}`,
        ...choice.fellBack,
      ],
    };
  },
} as const;
