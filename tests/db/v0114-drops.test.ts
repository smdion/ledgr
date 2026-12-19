/**
 * What v0.11.4's tags drop, as the restore step runs it: an older backup loses it and keeps the
 * rest. A replay changes nothing. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { dropV0114 } from "@/lib/db/migrate/v0114-drops";
import { SQUASHED_LINE_TIP } from "@/lib/db/migrate/squashed-lines";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import { preUpgradeBackupTables, snapshotColumns } from "../../db-migrate";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";

const KEPT_YEAR = { id: 3, year: 2024, category: "HSA", is_finalized: true };

const older = (): Record<string, unknown[]> => ({
  annual_performance: [{ ...KEPT_YEAR, is_immutable: true }],
  retirement_scenarios: [{ id: 2, name: "Example", is_selected: true }],
});
const restored = { annual_performance: [KEPT_YEAR] };

describe("what v0.11.4's tags drop", () => {
  it("goes from an older backup, the rest stays, and a second pass changes nothing", () => {
    const tables = older();
    dropV0114(tables);
    expect(tables).toEqual(restored);
    dropV0114(tables);
    expect(tables).toEqual(restored);
  });

  it("leaves a backup without those tables as it is", () => {
    const tables: Record<string, unknown[]> = { people: [] };
    dropV0114(tables);
    expect(tables).toEqual({ people: [] });
  });

  it("goes when a v0.11.3 backup is restored", () => {
    const { tables } = transformBackupToCurrentSchema(
      older(),
      SQUASHED_LINE_TIP,
      pgJournal.entries.at(-1)!.tag,
    );
    expect(tables["annual_performance"]).toEqual(restored.annual_performance);
    expect(tables).not.toHaveProperty("retirement_scenarios");
  });

  it("a dropped table still goes into an upgrade's own backup, where the database holds it", () => {
    const present = new Set(["people", "retirement_scenarios"]);
    expect(preUpgradeBackupTables(present)).toContain("retirement_scenarios");
    expect(VERSION_TABLE_NAMES).not.toContain("retirement_scenarios");
  });

  // The last release of the squashed line refuses a database that lacks an
  // object of the baseline; one that has them all replays its old line.
  it.each([
    ["drizzle", pgJournal],
    ["drizzle-sqlite", sqliteJournal],
  ])(
    "%s: the newest schema lacks an object of the baseline",
    (folder, journal) => {
      const newest = snapshotColumns(folder, journal.entries.at(-1)!.idx);
      const lost = [...snapshotColumns(folder, 0)].flatMap(([table, columns]) =>
        columns
          .filter((c) => !newest.get(table)?.includes(c))
          .map((c) => `${table}.${c}`),
      );
      expect(lost).toContain("annual_performance.is_immutable");
    },
  );
});
