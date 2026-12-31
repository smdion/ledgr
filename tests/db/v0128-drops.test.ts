/**
 * What the bridge drops because nothing reads it, as the restore step runs it: an older backup
 * loses it and keeps the rest. A replay changes nothing. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as pg from "@/lib/db/schema-pg";
import { DROPPED_UNREAD_TABLES, dropV0128 } from "@/lib/db/migrate/v0128-drops";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import { preUpgradeBackupTables } from "../../db-migrate";
import pgJournal from "../../drizzle/meta/_journal.json";

const PERSON = { id: 1, name: "Example" };
const SETTINGS = { id: 4, person_id: 1, profile_id: 1, tax_multiplier: "1.1" };
const ACCOUNT = { id: 2, account_type: "ira", contribution_value: "100" };

const older = (): Record<string, unknown[]> => ({
  people: [{ ...PERSON, spouse_person_id: null }],
  retirement_settings: [
    { ...SETTINGS, return_after_retirement: "0.05", household_size: 2 },
  ],
  contribution_accounts: [{ ...ACCOUNT, allocation_priority: 3 }],
  budget_income_adjustments: [{ id: 1, job_id: 3, amount: "150.00" }],
  mc_user_presets: [{ id: 1, name: "Example" }],
});
const kept = {
  people: [PERSON],
  retirement_settings: [SETTINGS],
  contribution_accounts: [ACCOUNT],
};

describe("what the bridge drops", () => {
  it("goes from an older backup, the rest stays, and a second pass changes nothing", () => {
    const tables = older();
    dropV0128(tables);
    expect(tables).toEqual(kept);
    dropV0128(tables);
    expect(tables).toEqual(kept);
  });

  it("goes when a v0.12.7 backup is restored", () => {
    const { tables } = transformBackupToCurrentSchema(
      older(),
      pgJournal.entries.find((e) => e.idx === 20)!.tag,
      pgJournal.entries.at(-1)!.tag,
    );
    expect(tables["people"]).toEqual(kept.people);
    expect(tables["contribution_accounts"]![0]).not.toHaveProperty(
      "allocation_priority",
    );
    expect(tables["retirement_settings"]![0]).toMatchObject(SETTINGS);
    expect(tables["retirement_settings"]![0]).not.toHaveProperty(
      "return_after_retirement",
    );
    for (const table of DROPPED_UNREAD_TABLES)
      expect(tables).not.toHaveProperty(table);
  });

  it("a restore strips only columns the schema no longer holds", () => {
    const tables: Record<string, unknown[]> = {};
    for (const table of Object.values(pg) as unknown[])
      if (is(table, PgTable))
        tables[getTableName(table)] = [
          Object.fromEntries(
            Object.values(getTableColumns(table)).map((c) => [c.name, 1]),
          ),
        ];
    const whole = structuredClone(tables);
    dropV0128(tables);
    expect(tables).toEqual(whole);
  });

  it("a dropped table still goes into an upgrade's own backup, where the database holds it", () => {
    const present = new Set(["people", ...DROPPED_UNREAD_TABLES]);
    for (const table of DROPPED_UNREAD_TABLES) {
      expect(preUpgradeBackupTables(present)).toContain(table);
      expect(VERSION_TABLE_NAMES).not.toContain(table);
    }
  });
});
