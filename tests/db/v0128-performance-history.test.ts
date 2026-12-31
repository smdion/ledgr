/**
 * The Performance history tag (v0128-performance-history.ts) as the restore step runs it. The real
 * migrator runs the same rows on both databases in v0114-squash-cases.ts, and
 * tests/integration/performance-totals.test.ts holds the rows it writes to the Performance page.
 */
import { describe, it, expect } from "vitest";
import { PERFORMANCE_HISTORY_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-performance-history";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER,
  BEFORE,
  historyShown,
  NOT_A_NUMBER,
  REFUSED,
  TAG,
  totalsShown,
} from "./performance-history-cases";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const HEAD = pgJournal.entries.at(-1)!.tag;
const KEPT = "annual_performance_before_bridge";

/** BEFORE with `edit` made to its stored totals, converted. */
function converted(edit: (totals: Row[], tables: Tables) => void): Tables {
  const tables = structuredClone(BEFORE);
  edit(tables["annual_performance"]!, tables);
  convertBackup(tables, MIGRATION_CONVERTERS, TAG);
  return tables;
}
const histories = (tables: Tables) =>
  historyShown(tables).map(([year]) => year);
const AFTER_NAMES = AFTER.map(([year]) => year);

describe("the Performance history tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it("what no account's record holds becomes history rows, every old total is kept, and a replay writes nothing", () => {
    const tables = structuredClone(BEFORE);
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(historyShown(tables)).toEqual(AFTER);
    expect(totalsShown(tables[KEPT])).toEqual(
      totalsShown(BEFORE["annual_performance"]),
    );
    for (const table of Object.keys(BEFORE))
      expect(tables[table]).toEqual(BEFORE[table]);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0020_v0126_portfolio_brokerage_only", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0020_v0126_portfolio_brokerage_only", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with its history rows, and so does a backup of that",
    (from, dialect) => {
      const backup = structuredClone(BEFORE);
      // A column the totals had until v0.11.4; the kept copy has none.
      if (from.startsWith("0000"))
        for (const row of backup["annual_performance"]!)
          row["is_immutable"] = true;
      const at = "2026-12-04T18:00:00.000Z";
      const { tables } = transformFromSource(
        backup,
        { from, to: HEAD },
        dialect,
        at,
      );
      expect(historyShown(tables)).toEqual(AFTER);
      expect(totalsShown(tables[KEPT])).toEqual(
        totalsShown(BEFORE["annual_performance"]),
      );
      for (const row of tables[KEPT] as Row[])
        expect(row).not.toHaveProperty("is_immutable");

      const again = transformFromSource(
        structuredClone(tables) as Tables,
        { from: HEAD, to: HEAD },
        dialect,
        at,
      );
      expect(again.tables).toEqual(tables);
    },
  );

  it("a $0 row stays when it holds a typed return or lifetime money, and goes when it holds neither", () => {
    const hsa = (more: Row) =>
      histories(
        converted((totals) => {
          Object.assign(
            totals.find((r) => r["category"] === "HSA")!,
            {
              is_finalized: true,
              ...more,
            },
          );
        }),
      );
    expect(hsa({})).toEqual(AFTER_NAMES);
    expect(hsa({ annual_return_pct: "0.000000" })).toEqual(AFTER_NAMES);
    expect(hsa({ annual_return_pct: "0.010000" })).toEqual([
      ...AFTER_NAMES,
      "2003 HSA",
    ]);
    expect(hsa({ lifetime_gains: "25.00" })).toEqual([
      ...AFTER_NAMES,
      "2003 HSA",
    ]);
  });

  it("a $0 Retirement category beside a typed-over Portfolio brokerage is left out, not refused", () => {
    const tables = structuredClone(BEFORE);
    tables["performance_accounts"] = [
      tables["performance_accounts"]!.find((a) => a["id"] === 813)!,
    ];
    tables["account_performance"] = [
      tables["account_performance"]!.find((r) => r["id"] === 825)!,
    ];
    const hsa = tables["annual_performance"]!.find((r) => r["id"] === 838)!;
    tables["annual_performance"] = [
      { ...hsa, is_finalized: true },
      {
        ...hsa,
        id: 840,
        category: "Brokerage",
        total_contributions: "500.00",
        ending_balance: "510.00",
        lifetime_contributions: "500.00",
        is_finalized: true,
      },
    ];
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(historyShown(tables)).toEqual([
      ["2003 Brokerage", [0, 0, 0, 10, 0], null, [0, 0, 0]],
    ]);
  });

  it("a record whose account is gone counts for nothing, as on the page", () => {
    const tables = converted((_totals, all) => {
      const [first] = all["account_performance"]!;
      all["account_performance"]!.push(
        { ...first, id: 891, performance_account_id: null },
        { ...first, id: 892, performance_account_id: 899 },
      );
    });
    expect(historyShown(tables)).toEqual(AFTER);
  });

  it("a household with no stored totals gets no rows", () => {
    const tables = converted((totals) => totals.splice(0));
    expect(tables["performance_history"] ?? []).toEqual([]);
    expect(tables[KEPT] ?? []).toEqual([]);
  });

  it("a total that can't be worked out again is refused, naming its year's rows and no amount", () => {
    const refuse = () =>
      convertBackup(structuredClone(NOT_A_NUMBER), MIGRATION_CONVERTERS, TAG);
    expect(refuse).toThrow(REFUSED);
    expect(refuse).toThrow(
      /^This backup can't be restored as it is: .*Nothing was restored\./,
    );
  });
});
