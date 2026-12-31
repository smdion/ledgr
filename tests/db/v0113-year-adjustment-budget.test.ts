/**
 * The year-adjustment-budget tag (v0113-year-adjustment-budget.ts) as the restore step runs it:
 * each year adjustment holding profileId gets one `budget` value and loses the two keys; every
 * other kind stays as stored, and a replay writes nothing. Invented amounts only.
 */
import { describe, it, expect } from "vitest";
import { YEAR_ADJUSTMENT_BUDGET_CONVERTER } from "@/lib/db/migrate/v0113-year-adjustment-budget";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { relocationScenarioFieldsSchema } from "@/lib/db/shapes/relocation-scenario";
import { pgJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  ADJUSTMENTS,
  READABLE,
  SCENARIOS,
  params,
} from "./year-adjustment-budget-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);
const BELOW_ZERO = ADJUSTMENTS.find(([kind]) => kind.startsWith("S6"))![2];

const backup = (text: boolean, scenarios = SCENARIOS) => ({
  relocation_scenarios: scenarios.map((s) => ({
    id: s.id,
    name: s.name,
    params: text ? JSON.stringify(s.before) : structuredClone(s.before),
  })),
});

const paramsOf = (t: Record<string, unknown[]>) =>
  (t["relocation_scenarios"] ?? []).map((r) => {
    const v = (r as Record<string, unknown>)["params"];
    if (typeof v !== "string") return v;
    const parsed: unknown = JSON.parse(v);
    return parsed;
  });

describe("the year-adjustment-budget tag", () => {
  it.each([
    ["JSON values", false],
    ["JSON text", true],
  ])(
    "groups each named profile and column (%s); a replay, twice, writes nothing",
    (_, text) => {
      const tables = expectRestoreReplaySafe(
        YEAR_ADJUSTMENT_BUDGET_CONVERTER,
        backup(text),
      );
      expect(paramsOf(tables)).toEqual(SCENARIOS.map((s) => s.after));
      // Text stays text.
      const stored = (
        tables["relocation_scenarios"]![0] as Record<string, unknown>
      )["params"];
      expect(typeof stored).toBe(text ? "string" : "object");
    },
  );

  it("notes the count, those with no column and the scenarios, and writes only the ones it changes", () => {
    const r = YEAR_ADJUSTMENT_BUDGET_CONVERTER.convert(backup(false));
    expect(r.updates.map((u) => u.id)).toEqual([1]);
    expect(r.notes).toEqual([
      "year adjustments given one budget value: 6 (of them with no column: 1) in 1 relocation scenarios",
    ]);
  });

  it.each([
    ["params that are not an object", "not json"],
    ["params with no adjustments", { currentProfileId: 1 }],
    ["adjustments that are not a list", { yearAdjustments: { profileId: 1 } }],
  ])("leaves %s as stored", (_, stored) => {
    const r = YEAR_ADJUSTMENT_BUDGET_CONVERTER.convert({
      relocation_scenarios: [{ id: 1, name: "Invented", params: stored }],
    });
    expect(r.updates).toEqual([]);
  });

  // v0.9.0, v0.11.1 and v0.11.2 backups: each converts, and the queries' schema reads it.
  it.each([
    ["0004_v090_debts", "sqlite"],
    ["0024_v0111_spouse_link", "sqlite"],
    ["0031_v0112_budget_changes", "sqlite"],
    ["0004_v090_debts", "postgres"],
    ["0024_v0111_spouse_link", "postgres"],
    ["0031_v0112_budget_changes", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores each kind as the tag stores it",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(dialect === "sqlite"),
        { from, to: TAGS.at(-1)! },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      // A later tag takes out the amount below $0, which no plan spends (v0128-held-relocation.ts).
      expect(paramsOf(tables)).toEqual(
        SCENARIOS.map(({ after }) => ({
          ...after,
          yearAdjustments: after.yearAdjustments.filter(
            (a) => a !== BELOW_ZERO,
          ),
        })),
      );
      const readable = transformFromSource(
        backup(dialect === "sqlite", [
          {
            id: 3,
            name: "Invented readable",
            before: params(READABLE.map(([, before]) => before)),
            after: params([]),
          },
        ]),
        { from, to: TAGS.at(-1)! },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      const [read] = paramsOf(readable.tables);
      expect(
        relocationScenarioFieldsSchema.parse(read).yearAdjustments,
      ).toEqual(
        // S4's column with no profile stays stored and is not read.
        READABLE.filter(([, , after]) => after !== BELOW_ZERO).map(
          ([, , { budgetColumn: _, ...read }]) => read,
        ),
      );
    },
  );

  it("a PostgreSQL backup's string scalar params stay as stored", () => {
    const text = JSON.stringify(SCENARIOS[0]!.before);
    const { tables } = transformFromSource(
      { relocation_scenarios: [{ id: 1, name: "Invented", params: text }] },
      { from: "0031_v0112_budget_changes", to: TAGS.at(-1)! },
      "postgres",
      "2026-06-15T12:00:00.000Z",
    );
    expect(
      (tables["relocation_scenarios"]![0] as Record<string, unknown>)["params"],
    ).toBe(text);
  });

  it("covers every stored kind", () => {
    expect(ADJUSTMENTS.map(([kind]) => kind.slice(0, 2))).toEqual(
      expect.arrayContaining(["S1", "S2", "S3", "S4", "S5", "S6", "S7"]),
    );
  });
});
