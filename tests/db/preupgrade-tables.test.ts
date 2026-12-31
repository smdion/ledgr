/**
 * PostgreSQL's pre-upgrade backup holds every versioned table, and a table a
 * migration declares it drops while the database still has it.
 */
import { expect, it, vi } from "vitest";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";

vi.mock("@/lib/db/migrate/migration-converters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MIGRATION_CONVERTERS: {
    "9998_invented": {
      tables: [],
      runs: "beforeSql",
      rowCounts: { drops: ["invented_drop", "invented_gone"] },
      convert: () => ({ updates: [], notes: [] }),
    },
  },
}));

import { preUpgradeBackupTables } from "../../db-migrate";

it("adds a table a migration drops, while the database holds it", () => {
  expect(preUpgradeBackupTables(new Set())).toEqual(VERSION_TABLE_NAMES);
  expect(preUpgradeBackupTables(new Set(["invented_drop"]))).toEqual([
    ...VERSION_TABLE_NAMES,
    "invented_drop",
  ]);
});
