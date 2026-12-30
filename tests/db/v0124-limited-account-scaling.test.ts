/**
 * The limited-account scaling tag (v0124-limited-account-scaling.ts) as the restore step runs it.
 * The real migrator runs the same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { LIMITED_ACCOUNT_SCALING_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0124-limited-account-scaling";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  ACCOUNTS,
  AFTER,
  scalings,
  TAG,
} from "./limited-account-scaling-cases";

type Row = Record<string, unknown>;
const HEAD = pgJournal.entries.at(-1)!.tag;

const backup = (): Record<string, Row[]> => ({
  performance_accounts: ACCOUNTS.map((a) => ({ ...a })),
});
const accounts = (tables: Record<string, unknown[]>) =>
  tables["performance_accounts"] as Row[];

describe("the limited-account scaling tag", () => {
  it("is in both journals, with its converter after the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("afterSql");
  });

  it("a limited account that followed pay grows with limits, nothing else changes, and a replay writes nothing", () => {
    const tables = backup();
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(scalings(accounts(tables))).toEqual(AFTER);
    const others = (rows: readonly Row[]) =>
      rows.map(({ contribution_scaling: _scaling, ...rest }) => rest);
    expect(others(accounts(tables))).toEqual(others(ACCOUNTS));
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(scalings(accounts(tables))).toEqual(AFTER);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0015_v0124_medicare_start", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0015_v0124_medicare_start", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with each account's scaling",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(),
        { from, to: HEAD },
        dialect,
        "2026-12-04T18:00:00.000Z",
      );
      expect(scalings(accounts(tables))).toEqual(AFTER);
    },
  );
});
