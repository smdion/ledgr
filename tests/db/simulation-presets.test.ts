/**
 * The shipped Simulation presets (reference-data/simulation-presets.json):
 * seeded only into a database whose preset tables are all empty, never
 * over rows already there, and holding what the methodology page states.
 */
import { describe, it, expect } from "vitest";
import { openTestSqlite } from "../helpers/db-harness";
import {
  parseSimulationPresets,
  SEEDED_PRESET_TABLES,
  seedSimulationPresetsSync,
  SIMULATION_PRESET_TABLES,
} from "@/lib/db/migrate/reference-reconcile-core";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { CLASS_FORECASTS } from "@/lib/config/class-forecasts";
import {
  CLASS_HISTORY,
  HISTORY_FIRST_YEAR,
  HISTORY_LAST_YEAR,
} from "@/lib/config/class-history";
import {
  CLASS_CORRELATIONS,
  CORRELATION_YEARS,
} from "@/lib/config/class-correlations";
import {
  buildCorrelationMatrix,
  choleskyFactor,
} from "@/lib/pure/simulation/random";
import type { BuiltInMix } from "@/lib/config/published-mix";
import { COMPOSITION_BUCKET_VALUES } from "@/lib/config/enum-values";

type Db = ReturnType<typeof openTestSqlite>;

const seed = (db: Db, file = readSimulationPresetsFile()) =>
  seedSimulationPresetsSync((text, params) => {
    const stmt = db.prepare(text);
    if (stmt.reader) return stmt.all(...params) as Record<string, unknown>[];
    stmt.run(...params);
    return [];
  }, file);

const count = (db: Db, table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

const tableRows = (db: Db) =>
  Object.fromEntries(
    SIMULATION_PRESET_TABLES.map((t) => [
      t,
      db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all(),
    ]),
  );

const emptyPresetTables = (db: Db) => {
  for (const t of [...SIMULATION_PRESET_TABLES].reverse())
    db.prepare(`DELETE FROM ${t}`).run();
};

describe("seeding the shipped presets", () => {
  it("a fresh database holds exactly the file", () => {
    const db = openTestSqlite();
    const file = readSimulationPresetsFile();
    for (const t of SEEDED_PRESET_TABLES)
      expect(count(db, t), t).toBe(file[t].length);
    // A built-in's published mix is read from the file; only a household's own version is stored.
    expect(count(db, "mc_preset_glide_paths")).toBe(0);
    const classes = new Map(
      (
        db
          .prepare(
            "SELECT id, name, mean_return, std_dev, source, first_year, last_year, kind FROM asset_class_params",
          )
          .all() as {
          id: number;
          name: string;
          mean_return: string;
          std_dev: string;
          source: string | null;
          first_year: number | null;
          last_year: number | null;
          kind: string | null;
        }[]
      ).map((c) => [c.id, c]),
    );
    for (const c of file.asset_class_params) {
      const row = [...classes.values()].find((r) => r.name === c.name);
      expect(
        row && {
          mean_return: Number(row.mean_return),
          std_dev: Number(row.std_dev),
          source: row.source,
          first_year: row.first_year,
          last_year: row.last_year,
          kind: row.kind,
        },
        c.name,
      ).toEqual({
        mean_return: c.mean_return,
        std_dev: c.std_dev,
        source: c.source,
        first_year: c.first_year,
        last_year: c.last_year,
        kind: c.kind,
      });
    }
  });

  it("running again inserts nothing", () => {
    const db = openTestSqlite();
    const before = tableRows(db);
    expect(seed(db)).toBe(0);
    expect(tableRows(db)).toEqual(before);
  });

  it("an install with preset rows keeps them as they are, even with one table emptied", () => {
    const db = openTestSqlite();
    db.prepare(
      "UPDATE asset_class_params SET mean_return = '0.123000' WHERE name = 'US Equities'",
    ).run();
    db.prepare("DELETE FROM asset_class_buckets").run();
    db.prepare("DELETE FROM mc_presets WHERE key = 'aggressive'").run();
    const before = tableRows(db);
    expect(seed(db)).toBe(0);
    expect(tableRows(db)).toEqual(before);
  });

  it("rows in any one preset table stop the seed", () => {
    const db = openTestSqlite();
    emptyPresetTables(db);
    db.prepare(
      "INSERT INTO asset_class_params (name, mean_return, std_dev) VALUES ('Own class', '0.07', '0.15')",
    ).run();
    expect(seed(db)).toBe(0);
    expect(count(db, "mc_presets")).toBe(0);
    expect(count(db, "asset_class_params")).toBe(1);
  });

  it("emptied preset tables (Reset all data) are seeded again", () => {
    const db = openTestSqlite();
    const file = readSimulationPresetsFile();
    emptyPresetTables(db);
    expect(seed(db)).toBe(
      SEEDED_PRESET_TABLES.reduce((n, t) => n + file[t].length, 0),
    );
    expect(count(db, "mc_presets")).toBe(file.mc_presets.length);
  });

  it("refuses a newer file format and a row naming a class it lacks", () => {
    const text = (f: unknown) => JSON.stringify(f);
    const file = readSimulationPresetsFile();
    expect(() =>
      parseSimulationPresets(text({ ...file, formatVersion: 99 })),
    ).toThrow(/newer than this app reads/);
    expect(() =>
      parseSimulationPresets(
        text({
          ...file,
          asset_class_buckets: [{ bucket: "cash", asset_class: "Nowhere" }],
        }),
      ),
    ).toThrow(/Nowhere/);
  });

  it("refuses a built-in mix that isn't whole: none or two for a preset, no source, points out of order or past 100%, a split off 100%, an unknown class, or a limit on a limited one", () => {
    const file = readSimulationPresetsFile();
    const [more, balanced, fewer] = file.built_in_mixes as [
      BuiltInMix,
      BuiltInMix,
      BuiltInMix,
    ];
    const parse = (built_in_mixes: unknown) => () =>
      parseSimulationPresets(JSON.stringify({ ...file, built_in_mixes }));
    const withPath = (path: object) =>
      parse([
        more,
        { ...balanced, path: { ...balanced.path, ...path } },
        fewer,
      ]);
    expect(parse(undefined)).toThrow(/built_in_mixes is missing/);
    expect(parse([more, fewer])).toThrow(/default has no built-in mix/);
    expect(parse([more, balanced, balanced, fewer])).toThrow(/more than one/);
    expect(
      parse([
        more,
        { ...balanced, source: { ...balanced.source, document: "" } },
        fewer,
      ]),
    ).toThrow(/source is incomplete/);
    expect(withPath({ points: [] })).toThrow(/has no points/);
    expect(withPath({ points: [...balanced.path.points].reverse() })).toThrow(
      /out of order/,
    );
    expect(withPath({ points: [{ at: 0, stocks: 0.9, tips: 0.2 }] })).toThrow(
      /outside 0% to 100%/,
    );
    expect(withPath({ clock: "year" })).toThrow(/unknown clock/);
    expect(withPath({ bondSplit: { "US Bonds": 0.7 } })).toThrow(
      /split sums to 0.7/,
    );
    expect(withPath({ tipsClass: "Nowhere" })).toThrow(/Nowhere/);
    expect(withPath({ atMost: "conservative" })).toThrow(
      /limit conservative is not a built-in of its own/,
    );
  });

  it("refuses a figure that isn't finite and a correlation outside [-1, 1]", () => {
    const file = readSimulationPresetsFile();
    const withRow = (table: string, i: number, row: object) =>
      JSON.stringify({
        ...file,
        [table]: (file[table as keyof typeof file] as object[]).map((r, j) =>
          j === i ? { ...r, ...row } : r,
        ),
      });
    expect(() =>
      parseSimulationPresets(
        withRow("asset_class_params", 0, { mean_return: 7 }).replace(
          '"mean_return":7',
          '"mean_return":1e999',
        ),
      ),
    ).toThrow(/mean_return is not a finite number/);
    expect(() =>
      parseSimulationPresets(
        withRow("asset_class_correlations", 0, { correlation: 1.2 }),
      ),
    ).toThrow(/outside \[-1, 1\]/);
  });

  it("ships each pair of classes once: no class paired with itself, no pair in both orders", () => {
    const rows = readSimulationPresetsFile().asset_class_correlations;
    const classes = readSimulationPresetsFile().asset_class_params.map(
      (c) => c.name,
    );
    const pairs = rows.map((r) => [r.class_a, r.class_b].sort().join("/"));
    expect(rows.every((r) => r.class_a !== r.class_b)).toBe(true);
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(pairs).toHaveLength((classes.length * (classes.length - 1)) / 2);
  });

  it("refuses a class row with an unknown key, without a text source, with years that aren't a whole-year span or both null, or with a kind the sampler doesn't read", () => {
    const file = readSimulationPresetsFile();
    const withClass = (row: object) =>
      JSON.stringify({
        ...file,
        asset_class_params: file.asset_class_params.map((r, j) =>
          j === 0 ? { ...r, ...row } : r,
        ),
      });
    expect(() =>
      parseSimulationPresets(withClass({ source: undefined })),
    ).toThrow(/has no source/);
    expect(() => parseSimulationPresets(withClass({ years: null }))).toThrow(
      /has an unknown key years/,
    );
    for (const years of [
      { first_year: 1928, last_year: null },
      { first_year: "1928", last_year: 2025 },
      { first_year: 2025, last_year: 1928 },
      { first_year: 1928.5, last_year: 2025 },
    ])
      expect(() => parseSimulationPresets(withClass(years))).toThrow(
        /years are not a span of whole years/,
      );
    expect(() =>
      parseSimulationPresets(withClass({ kind: "geometric" })),
    ).toThrow(/figure kind is unknown/);
  });
});

describe("the shipped bucket links", () => {
  it("map each composition bucket to its own class, `other` to none", () => {
    const db = openTestSqlite();
    const links = db
      .prepare(
        "SELECT b.bucket, a.name FROM asset_class_buckets b JOIN asset_class_params a ON a.id = b.asset_class_id ORDER BY b.bucket",
      )
      .all();
    expect(links).toEqual([
      { bucket: "cash", name: "Cash" },
      { bucket: "intl_bond", name: "International Bonds" },
      { bucket: "intl_equity", name: "International Equities" },
      { bucket: "tips", name: "TIPS" },
      { bucket: "us_bond", name: "US Bonds" },
      { bucket: "us_equity", name: "US Equities" },
    ]);
    for (const { bucket } of readSimulationPresetsFile().asset_class_buckets)
      expect(COMPOSITION_BUCKET_VALUES).toContain(bucket);
  });
});

describe("the shipped presets match what the pages state", () => {
  const file = readSimulationPresetsFile();

  it("asset class figures: market history above inflation, from the years it names", () => {
    expect(
      file.asset_class_params.map((c) => [c.name, c.mean_return, c.std_dev]),
    ).toEqual(
      Object.entries(CLASS_HISTORY).map(([name, c]) => [
        name,
        c.compounded,
        c.volatility,
      ]),
    );
    for (const c of file.asset_class_params) {
      expect(c.kind, c.name).toBe("compounded");
      expect(c.source, c.name).toBe(
        `Ledgr, from public market history, ${HISTORY_FIRST_YEAR} to ${HISTORY_LAST_YEAR}`,
      );
      expect([c.first_year, c.last_year]).toEqual([
        HISTORY_FIRST_YEAR,
        HISTORY_LAST_YEAR,
      ]);
    }
  });

  it("Vanguard's forecast names the same classes", () => {
    expect(Object.keys(CLASS_FORECASTS)).toEqual(Object.keys(CLASS_HISTORY));
  });

  it("correlations: the values the methodology page lists, from the years it names", () => {
    const listed = (rows: readonly (readonly [string, string, number])[]) =>
      rows.map(([a, b, value]) => [...[a, b].sort(), value].join("/")).sort();
    expect(
      listed(
        file.asset_class_correlations.map(
          (r) => [r.class_a, r.class_b, r.correlation] as const,
        ),
      ),
    ).toEqual(listed(CLASS_CORRELATIONS));
    for (const r of file.asset_class_correlations)
      expect(r.source).toContain(CORRELATION_YEARS);
  });

  it("correlations: some set of returns can have them, with room to spare", () => {
    const classes = file.asset_class_params.map((c, id) => ({ id, ...c }));
    const id = (name: string) => classes.find((c) => c.name === name)!.id;
    const matrix = buildCorrelationMatrix(
      classes,
      file.asset_class_correlations.map((r) => ({
        classAId: id(r.class_a),
        classBId: id(r.class_b),
        correlation: r.correlation,
      })),
    );
    const factor = choleskyFactor(matrix)!;
    for (const [i, row] of factor.entries())
      expect(row[i]).toBeGreaterThan(0.25);
  });
});
