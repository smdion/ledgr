/**
 * Invented households for the growth-model tag: each kind of install (K1 to K9 of the design's
 * table) before the tag, and as the tag stores it. Classes 1 (stocks) and 2 (bonds); profiles
 * 1 and 2 (Alex, Sam). Shares are invented.
 */
export { GROWTH_MODEL_TAG as TAG } from "@/lib/db/migrate/v0113-growth-model";

type Row = Record<string, unknown>;

/** A saved setting as the three paths hold it: the value, JSON text on SQLite. */
export const setting = (id: number, key: string, value: unknown) => ({
  id,
  key,
  value,
});

/** A mix of two ages over classes 1 and 2: [age, stock share]. */
export const mix = (...points: [number, number][]) =>
  points.map(([age, stocks]) => ({
    age,
    allocations: { "1": stocks, "2": Number((1 - stocks).toFixed(6)) },
  }));

const presetRows = (presetId: number, points: [number, number][]) =>
  points.flatMap(([age, stocks]) => [
    {
      preset_id: presetId,
      age,
      asset_class_id: 1,
      allocation: stocks.toFixed(6),
    },
    {
      preset_id: presetId,
      age,
      asset_class_id: 2,
      allocation: (1 - stocks).toFixed(6),
    },
  ]);

/** The shipped system glide paths, as the tag reads them. */
export const SYSTEM = {
  mc_presets: [
    { id: 1, key: "aggressive" },
    { id: 2, key: "default" },
    { id: 3, key: "conservative" },
  ] as Row[],
  mc_preset_glide_paths: [
    ...presetRows(1, [
      [30, 0.95],
      [65, 0.6],
    ]),
    ...presetRows(2, [
      [30, 0.9],
      [65, 0.5],
    ]),
    ...presetRows(3, [
      [30, 0.75],
      [65, 0.3],
    ]),
  ] as Row[],
};

/** Custom rows in glide_path_allocations (ids from 1). */
export const customRows = (...points: [number, number][]): Row[] =>
  presetRows(0, points).map((r, i) => {
    const { preset_id: _, ...rest } = r;
    return { id: i + 1, ...rest };
  });

const profile = (id: number, extra: Row = {}): Row => ({
  id,
  name: `Profile ${id}`,
  glide_path: "default",
  growth: "table",
  ...extra,
});

export type Case = {
  kind: string;
  settings: Row[];
  allocations: Row[];
  profiles: Row[];
  /** The return rate table the backup holds; left out of a backup when absent. */
  rates?: Row[];
  /** After the tag: the return rate rows left, when not all of `rates`. */
  ratesLeft?: number;
  /** After the tag: each profile's glide_path. */
  glidePaths: string[];
  /** After the tag: Custom rows copied, per profile id. */
  copied: Record<number, number>;
  /** After the tag: the app_settings keys left. */
  keysLeft: string[];
  /** The merge value after the tag, or null for none. */
  merge: { setAside: unknown[]; notes: unknown[] } | null;
};

const TWO = [profile(1), profile(2)];

/** The shipped rule's line at 65 as Ledgr wrote it into an empty table: 10% from 0, then 0.1
 *  point lower each year from 21 to 5.5% at 65, as SQLite stores the decimal text. */
export const SEEDED: Row[] = [
  { id: 1, age: 0, rate_of_return: "0.100000" },
  ...Array.from({ length: 45 }, (_, i) => ({
    id: i + 2,
    age: 21 + i,
    rate_of_return: (0.099 - i / 1000).toFixed(6),
  })),
];
const CUSTOM = customRows([30, 0.8], [65, 0.4]);

export const CASES: Case[] = [
  {
    kind: "K1 no saved preset, no Benchmarks mix",
    settings: [],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K1 Default saved",
    settings: [setting(1, "simulation_preset", "default")],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K2 Aggressive",
    settings: [setting(1, "simulation_preset", "aggressive")],
    allocations: [],
    profiles: TWO,
    glidePaths: ["aggressive", "aggressive"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K3 Conservative",
    settings: [setting(1, "simulation_preset", "conservative")],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["conservative"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K4 Custom with rows, two profiles",
    settings: [setting(1, "simulation_preset", "custom")],
    allocations: CUSTOM,
    profiles: TWO,
    glidePaths: ["custom", "custom"],
    copied: { 1: 4, 2: 4 },
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K5 Benchmarks mix that differs from the Simulation's",
    settings: [
      setting(1, "simulation_preset", "aggressive"),
      setting(2, "current_glide_path", mix([30, 0.6], [65, 0.4])),
    ],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["aggressive"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [
        {
          source: "benchmarks",
          readable: true,
          rows: mix([30, 0.6], [65, 0.4]),
        },
      ],
      notes: [],
    },
  },
  {
    kind: "K5 Benchmarks mix equal to the Simulation's (within 0.1 point)",
    settings: [
      setting(1, "simulation_preset", "default"),
      setting(2, "current_glide_path", mix([30, 0.9005], [65, 0.5])),
    ],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K5 Benchmarks mix that cannot be read",
    settings: [setting(1, "current_glide_path", [{ age: "x" }])],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [
        {
          source: "benchmarks",
          readable: false,
          rows: null,
          stored: [{ age: "x" }],
        },
      ],
      notes: [],
    },
  },
  {
    kind: "K6 saved Preset's centre",
    settings: [setting(1, "simulation_return_centre", "preset")],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: { setAside: [], notes: [{ kind: "centrePreset" }] },
  },
  {
    kind: "K7 an empty rate table on an install with a profile stays empty (the rule)",
    settings: [],
    allocations: [],
    rates: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K7 a table equal to the seeded line becomes the rule",
    settings: [],
    allocations: [],
    rates: SEEDED,
    ratesLeft: 0,
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K7 the seeded line with one rate typed over stays a table",
    settings: [],
    allocations: [],
    rates: SEEDED.map((r) =>
      r["age"] === 40 ? { ...r, rate_of_return: "0.090000" } : r,
    ),
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K7 the seeded line with a row added stays a table",
    settings: [],
    allocations: [],
    rates: [...SEEDED, { id: 99, age: 80, rate_of_return: "0.050000" }],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K7 a typed rate table is left alone",
    settings: [],
    allocations: [],
    rates: [{ id: 1, age: 0, rate_of_return: "0.070000" }],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K7 an empty rate table and no profile (a fresh install)",
    settings: [],
    allocations: [],
    rates: [],
    profiles: [],
    glidePaths: [],
    copied: {},
    keysLeft: [],
    merge: null,
  },
  {
    kind: "K8 Custom rows under a named preset are set aside",
    settings: [setting(1, "simulation_preset", "conservative")],
    allocations: CUSTOM,
    profiles: TWO,
    glidePaths: ["conservative", "conservative"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [
        {
          source: "custom",
          readable: true,
          rows: mix([30, 0.8], [65, 0.4]),
        },
      ],
      notes: [],
    },
  },
  {
    kind: "K9 Custom with no rows",
    settings: [setting(1, "simulation_preset", "custom")],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: { setAside: [], notes: [{ kind: "customNoMix" }] },
  },
  {
    kind: "K9 a preset this version does not know",
    settings: [setting(1, "simulation_preset", "balanced")],
    allocations: [],
    profiles: [profile(1)],
    glidePaths: ["default"],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [],
      notes: [{ kind: "unknownPreset", value: "balanced" }],
    },
  },
  {
    kind: "no Retirement profile: the preset and the Custom rows are set aside",
    settings: [setting(1, "simulation_preset", "aggressive")],
    allocations: CUSTOM,
    profiles: [],
    glidePaths: [],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [
        { source: "custom", readable: true, rows: mix([30, 0.8], [65, 0.4]) },
        { source: "preset", readable: true, rows: null, preset: "aggressive" },
      ],
      notes: [],
    },
  },
  {
    kind: "no Retirement profile, Custom with rows: only the rows are set aside",
    settings: [setting(1, "simulation_preset", "custom")],
    allocations: CUSTOM,
    profiles: [],
    glidePaths: [],
    copied: {},
    keysLeft: ["growth_model_merge"],
    merge: {
      setAside: [
        { source: "custom", readable: true, rows: mix([30, 0.8], [65, 0.4]) },
      ],
      notes: [],
    },
  },
];
