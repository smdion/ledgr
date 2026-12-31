/**
 * The connections fence and the closed-set check on SQLite (the cases are in
 * ./backup-fence-cases and ./closed-set-import-cases, shared with
 * PostgreSQL): each case runs on a fresh migrated database.
 */
import "../routers/setup-mocks";
import { describe } from "vitest";
import { createTestCaller } from "../routers/setup-app";
import { backupFenceCases } from "./backup-fence-cases";
import { versionRestoreSettingsCases } from "./version-restore-settings-cases";
import { versionRestoreConverterCases } from "./version-restore-converter-cases";
import { backupJsonValueCases } from "./backup-json-values-cases";
import { sameVersionRestoreCases } from "./same-version-restore-cases";
import { fullHouseholdRestoreCases } from "./full-household-restore-cases";
import { savedVersionConversionCases } from "./saved-version-conversion-cases";
import {
  closedSetImportCases,
  danglingReferenceCases,
  unknownAccountTypeCases,
} from "./closed-set-import-cases";

async function fresh() {
  const { rawDb, cleanup } = await createTestCaller();
  return { db: rawDb, done: cleanup };
}

describe("what a backup keeps from today (SQLite)", () => {
  backupFenceCases(fresh);
});

describe("settings through a version restore (SQLite)", () => {
  versionRestoreSettingsCases(fresh);
});

describe("data-converting tags through a version restore (SQLite)", () => {
  versionRestoreConverterCases(fresh);
});

describe("a backup at this version through the ladder (SQLite)", () => {
  sameVersionRestoreCases(fresh);
});

describe("a full household through a restore (SQLite)", () => {
  fullHouseholdRestoreCases(fresh);
});

describe("saved versions converted at the server's start (SQLite)", () => {
  savedVersionConversionCases(fresh);
});

describe("JSON values on import and restore (SQLite)", () => {
  backupJsonValueCases(fresh);
});

describe("closed-set values on import and restore (SQLite)", () => {
  closedSetImportCases(fresh);
  unknownAccountTypeCases(fresh);
  danglingReferenceCases(fresh);
});
