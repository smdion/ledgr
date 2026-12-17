/**
 * The drop tag (v0113-drop-budget-overrides.ts) as the restore step runs it:
 * the marker setting tag 0031 writes is deleted, every other setting stays,
 * and a restore leaves out the per-person budget table. A replay writes
 * nothing. Invented rows and amounts only.
 */
import { describe, it, expect } from "vitest";
import {
  DROP_BUDGET_OVERRIDES_CONVERTER,
  DROP_BUDGET_OVERRIDES_TAG,
  DROPPED_BUDGET_TABLE,
} from "@/lib/db/migrate/v0113-drop-budget-overrides";
import { BUDGET_CHANGES_COPIED_KEY } from "@/lib/db/migrate/v0112-budget-changes";
import { RETIREMENT_PERSON_VALUES_TAG } from "@/lib/db/migrate/v0113-retirement-person-values";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER,
  OLD_ROWS,
  PEOPLE,
  PROFILES,
  TAG as COPY_TAG,
} from "./budget-changes-cases";

type Row = Record<string, unknown>;
const TAGS = pgJournal.entries.map((e) => e.tag);
const MARKER = {
  id: 7,
  key: BUDGET_CHANGES_COPIED_KEY,
  value: { tag: COPY_TAG },
};
// JSON text, as a SQLite backup holds it: the JSON-quote tag quotes bare text.
const OTHER_SETTING = { id: 8, key: "example_setting", value: '"kept"' };

/** Each change, in (profile, year) order, as numbers. */
const changes = (t: Record<string, unknown[]>) =>
  ((t["retirement_budget_changes"] ?? []) as Row[])
    .map((c) => ({
      profileId: Number(c["profile_id"]),
      year: Number(c["projection_year"]),
      monthly: Number(c["override_monthly_budget"]),
      notes: c["notes"] ?? null,
    }))
    .sort((a, b) => a.profileId - b.profileId || a.year - b.year);

/** The marker the later filing-status tag writes on a restore to the tip. */
const FILING_MARKER = expect.objectContaining({
  key: "tax_filing_status_upgrade",
  value: '"settled"',
});

describe("the drop tag", () => {
  it("is the journal's tag after the person-values tag in both dialects, its converter before the SQL", () => {
    expect(TAGS.indexOf(DROP_BUDGET_OVERRIDES_TAG)).toBe(
      TAGS.indexOf(RETIREMENT_PERSON_VALUES_TAG) + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(DROP_BUDGET_OVERRIDES_TAG)).toEqual([
      DROP_BUDGET_OVERRIDES_CONVERTER,
    ]);
    expect(DROP_BUDGET_OVERRIDES_CONVERTER.runs).toBe("beforeSql");
    expect(DROP_BUDGET_OVERRIDES_CONVERTER.rowCounts).toEqual({
      shrinks: ["app_settings"],
      drops: [DROPPED_BUDGET_TABLE],
    });
  });

  it("no backup table list holds the dropped table", () => {
    expect(VERSION_TABLE_NAMES).not.toContain(DROPPED_BUDGET_TABLE);
  });

  it("deletes the marker by id, keeps every other setting and the old rows it counts, and a replay writes nothing", () => {
    const tables = expectRestoreReplaySafe(DROP_BUDGET_OVERRIDES_CONVERTER, {
      app_settings: [MARKER, OTHER_SETTING],
      [DROPPED_BUDGET_TABLE]: OLD_ROWS,
    });
    expect(tables["app_settings"]).toEqual([OTHER_SETTING]);
    expect(tables[DROPPED_BUDGET_TABLE]).toEqual(OLD_ROWS);
  });

  it("counts what it deletes and the old table's rows", () => {
    const r = DROP_BUDGET_OVERRIDES_CONVERTER.convert({
      app_settings: [MARKER, OTHER_SETTING],
      [DROPPED_BUDGET_TABLE]: OLD_ROWS,
    });
    expect(r.deletes).toEqual([{ table: "app_settings", id: MARKER.id }]);
    expect(r.notes).toEqual([
      "1 retired app settings deleted",
      `rows in ${DROPPED_BUDGET_TABLE}, which the tag drops: ${OLD_ROWS.length}`,
    ]);
  });

  it("deletes nothing on an install with no marker and no old table", () => {
    const r = DROP_BUDGET_OVERRIDES_CONVERTER.convert({
      app_settings: [OTHER_SETTING],
    });
    expect(r.deletes).toEqual([]);
    expect(r.notes).toEqual([
      "0 retired app settings deleted",
      `rows in ${DROPPED_BUDGET_TABLE}, which the tag drops: 0`,
    ]);
  });

  it("a v0.11.1 backup restores with its changes copied, the marker gone and the old table left out", () => {
    const { tables } = transformBackupToCurrentSchema(
      {
        people: PEOPLE,
        retirement_profiles: PROFILES,
        app_settings: [OTHER_SETTING],
        [DROPPED_BUDGET_TABLE]: OLD_ROWS,
      },
      "0024_v0111_spouse_link",
      TAGS.at(-1)!,
    );
    expect(changes(tables)).toEqual(AFTER);
    expect(tables["app_settings"]).toEqual([OTHER_SETTING, FILING_MARKER]);
    expect(tables).not.toHaveProperty(DROPPED_BUDGET_TABLE);
  });

  it("a v0.11.2 backup restores the household's later edits, copies nothing again, and loses the marker and the old table", () => {
    const edited = {
      id: 40,
      profile_id: PROFILES[1]!.id,
      projection_year: 2060,
      override_monthly_budget: "2500.00",
      notes: null,
    };
    const { tables } = transformBackupToCurrentSchema(
      {
        people: PEOPLE,
        retirement_profiles: PROFILES,
        app_settings: [MARKER, OTHER_SETTING],
        [DROPPED_BUDGET_TABLE]: OLD_ROWS,
        retirement_budget_changes: [edited],
      },
      "0032_v0112_part_d",
      TAGS.at(-1)!,
    );
    expect(changes(tables)).toEqual([
      { profileId: PROFILES[1]!.id, year: 2060, monthly: 2500, notes: null },
    ]);
    expect(tables["app_settings"]).toEqual([OTHER_SETTING, FILING_MARKER]);
    expect(tables).not.toHaveProperty(DROPPED_BUDGET_TABLE);
  });
});
