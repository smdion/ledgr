/**
 * The growth-model tag (v0113-growth-model.ts) as the restore step runs it: each saved Simulation
 * preset, Benchmarks mix and Custom glide path becomes the profiles' glide path key and Custom
 * rows, the log counts each mix no profile takes, the retired inputs go, and a replay writes nothing.
 * Invented households only (growth-model-cases.ts).
 */
import { describe, it, expect } from "vitest";
import { GROWTH_MODEL_CONVERTER } from "@/lib/db/migrate/v0113-growth-model";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import { CASES, SYSTEM, TAG, type Case } from "./growth-model-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);

type Row = Record<string, unknown>;

/** A backup of one case: SQLite keeps a setting's value as JSON text, PostgreSQL as the value. */
const backup = (c: Case, text: boolean): Record<string, unknown[]> => ({
  app_settings: c.settings.map((s) => ({
    ...s,
    value: text ? JSON.stringify(s.value) : structuredClone(s.value),
  })),
  glide_path_allocations: structuredClone(c.allocations),
  retirement_profiles: structuredClone(c.profiles),
  ...(c.rates ? { return_rate_table: structuredClone(c.rates) } : {}),
  mc_presets: structuredClone(SYSTEM.mc_presets),
  mc_preset_glide_paths: structuredClone(SYSTEM.mc_preset_glide_paths),
});

const rows = (t: Record<string, unknown[]>, name: string) =>
  (t[name] ?? []) as Row[];

/** The startup log's lines on what the tag left out, in the case list's terms. */
function logged(t: Record<string, unknown[]>) {
  const { notes } = GROWTH_MODEL_CONVERTER.convert(t);
  const line = (start: string) => notes.find((n) => n.startsWith(start));
  return {
    notCarried: line("mixes not carried over: ")?.split(";")[0],
    fellBack: line("Saved Simulation preset "),
  };
}

const expectedLog = (c: Case) => {
  const left = c.notCarried ?? [];
  const named = left.length > 0 ? ` (${left.join(", ")})` : "";
  return {
    notCarried: `mixes not carried over: ${left.length}${named}`,
    fellBack:
      c.fellBack && `Saved Simulation preset ${c.fellBack}: Balanced is used`,
  };
};

function expectConverted(t: Record<string, unknown[]>, c: Case) {
  expect(
    rows(t, "retirement_profiles").map((p) => p["glide_path"] ?? "default"),
  ).toEqual(c.glidePaths);
  expect(rows(t, "glide_path_allocations")).toEqual([]);
  const copied: Record<number, number> = {};
  for (const r of rows(t, "retirement_profile_glide_paths"))
    copied[Number(r["profile_id"])] =
      (copied[Number(r["profile_id"])] ?? 0) + 1;
  expect(copied).toEqual(c.copied);
  expect(rows(t, "app_settings")).toEqual([]);
  // Every profile stays on the return table.
  for (const p of rows(t, "retirement_profiles"))
    expect(p["growth"] ?? "table").toBe("table");
  if (c.rates)
    expect(rows(t, "return_rate_table")).toHaveLength(
      c.ratesLeft ?? c.rates.length,
    );
}

describe("the growth-model tag", () => {
  it("is the journal's tag after the JSON-quote tag in both dialects, its converter after the SQL", () => {
    expect(TAGS.indexOf(TAG)).toBe(
      TAGS.indexOf("0034_v0113_sqlite_json_quote") + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([GROWTH_MODEL_CONVERTER]);
    expect(GROWTH_MODEL_CONVERTER.runs).toBe("afterSql");
    expect(GROWTH_MODEL_CONVERTER.rowCounts).toEqual({
      grows: ["retirement_profile_glide_paths"],
      shrinks: ["app_settings", "glide_path_allocations", "return_rate_table"],
    });
  });

  describe.each([
    ["JSON values", false],
    ["JSON text", true],
  ])("%s", (_, text) => {
    it.each(CASES.map((c) => [c.kind, c] as const))(
      "%s: converts, and a replay, twice, writes nothing",
      (_kind, c) => {
        const tables = expectRestoreReplaySafe(
          GROWTH_MODEL_CONVERTER,
          backup(c, text),
        );
        expectConverted(tables, c);
      },
    );

    it.each(
      CASES.filter((c) => c.settings.length + c.allocations.length > 0).map(
        (c) => [c.kind, c] as const,
      ),
    )("%s: the log names what was left out", (_kind, c) => {
      expect(logged(backup(c, text))).toEqual(expectedLog(c));
    });
  });

  it("copies each Custom row unchanged onto every profile", () => {
    const c = CASES.find((x) => x.kind.startsWith("K4"))!;
    const tables = expectRestoreReplaySafe(
      GROWTH_MODEL_CONVERTER,
      backup(c, false),
    );
    const own = (profile: number) =>
      rows(tables, "retirement_profile_glide_paths")
        .filter((r) => r["profile_id"] === profile)
        .map(({ age, asset_class_id, allocation }) => ({
          age,
          asset_class_id,
          allocation,
        }));
    expect(own(1)).toEqual(
      c.allocations.map(({ age, asset_class_id, allocation }) => ({
        age,
        asset_class_id,
        allocation,
      })),
    );
    expect(own(2)).toEqual(own(1));
  });

  it("leaves a setting it doesn't know as stored", () => {
    const c = CASES.find((x) => x.kind.startsWith("K8"))!;
    const t = backup(c, false);
    const other = { id: 9, key: "growth_model_merge", value: { notes: [] } };
    t["app_settings"]!.push(other);
    const done = expectRestoreReplaySafe(GROWTH_MODEL_CONVERTER, t);
    expect(rows(done, "app_settings")).toEqual([other]);
  });

  it("writes nothing for an install with no retired input", () => {
    const empty = CASES[0]!;
    const r = GROWTH_MODEL_CONVERTER.convert(backup(empty, false));
    expect(r).toEqual({ updates: [], notes: [] });
  });

  it("reads a preset stored as plain text, and one of another type, as the page did", () => {
    const base = CASES.find((x) => x.kind.startsWith("K2"))!;
    const plain = backup(base, false);
    plain["app_settings"] = [
      { id: 1, key: "simulation_preset", value: "conservative" },
    ];
    expect(
      rows(
        expectRestoreReplaySafe(GROWTH_MODEL_CONVERTER, plain),
        "retirement_profiles",
      )[0]!["glide_path"],
    ).toBe("conservative");
    const number = backup(base, false);
    number["app_settings"] = [{ id: 1, key: "simulation_preset", value: 7 }];
    expect(logged(number).fellBack).toBe(
      "Saved Simulation preset not known: Balanced is used",
    );
    const done = expectRestoreReplaySafe(GROWTH_MODEL_CONVERTER, number);
    expect(rows(done, "app_settings")).toEqual([]);
  });

  // Backups from before the tag: each converts, and a profile has the new columns after.
  it.each([
    ["0004_v090_debts", "sqlite"],
    ["0024_v0111_spouse_link", "sqlite"],
    ["0031_v0112_budget_changes", "sqlite"],
    ["0004_v090_debts", "postgres"],
    ["0031_v0112_budget_changes", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores each kind as the tag stores it",
    (from, dialect) => {
      for (const c of CASES.filter((x) => x.profiles.length > 0)) {
        const source = backup(c, dialect === "sqlite");
        // An older backup has no glide path columns.
        source["retirement_profiles"] = c.profiles.map(
          ({ glide_path: _g, growth: _t, ...rest }) => rest,
        );
        const { tables } = transformFromSource(
          source,
          { from, to: TAGS.at(-1)! },
          dialect,
          "2026-06-15T12:00:00.000Z",
        );
        expect(
          rows(tables, "retirement_profiles").map(
            (p) => p["glide_path"] ?? "default",
          ),
          c.kind,
        ).toEqual(c.glidePaths);
        expect(rows(tables, "glide_path_allocations"), c.kind).toEqual([]);
      }
    },
  );
});
