/**
 * The filing-status tag (v0113-filing-status.ts) as the restore step runs it: an install with no
 * saved return status gets the W-4 box this year's figures read in its place, with a marker to
 * confirm it; every install gets the marker, and a replay writes nothing. Invented rows only.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  FILING_STATUS_CONVERTER,
  FILING_STATUS_UPGRADE_AT_TAG,
} from "@/lib/db/migrate/v0113-filing-status";
import { FILING_STATUS_UPGRADE_VALUES } from "@/lib/config/filing-status";
import { SK_TAX_FILING_STATUS_UPGRADE } from "@/lib/constants/settings-keys";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { parsedJson } from "@/lib/db/migrate/converter-rows";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  CASES,
  MARKER_KEY,
  TAG,
  UPGRADE_DAY,
  installTables,
  type Added,
} from "./filing-status-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);

/** The settings the tag added, as values. */
function added(tables: Record<string, unknown[]>, savedKeys: number): Added {
  const rows = (tables["app_settings"] ?? []).slice(savedKeys) as {
    key: string;
    value: unknown;
  }[];
  const value = (key: string) => {
    const v = rows.find((r) => r.key === key)?.value;
    return typeof v === "string" ? parsedJson(v) : v;
  };
  const status = value("tax_filing_status");
  return {
    ...(status === undefined ? {} : { status: status as string }),
    marker: value(MARKER_KEY) as Added["marker"],
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the filing-status tag", () => {
  it("is the journal's tag after the one-active-budget-profile tag in both dialects, its converter after the SQL, growing app_settings only", () => {
    expect(TAGS.indexOf(TAG)).toBe(
      TAGS.indexOf("0039_v0113_one_active_budget_profile") + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([FILING_STATUS_CONVERTER]);
    expect(FILING_STATUS_CONVERTER.runs).toBe("afterSql");
    expect(FILING_STATUS_CONVERTER.rowCounts).toEqual({
      grows: ["app_settings"],
    });
  });

  it("writes the marker the live code reads: its key and closed set", () => {
    expect(MARKER_KEY).toBe(SK_TAX_FILING_STATUS_UPGRADE);
    expect(FILING_STATUS_UPGRADE_AT_TAG).toEqual(FILING_STATUS_UPGRADE_VALUES);
  });

  describe.each([
    ["JSON values", false],
    ["JSON text", true],
  ])("over a backup's tables (%s)", (_, text) => {
    it.each(CASES)("$name; a replay, twice, writes nothing", (c) => {
      const tables = installTables(c.install, text);
      const savedKeys = tables["app_settings"]!.length;
      const out = expectRestoreReplaySafe(
        FILING_STATUS_CONVERTER,
        tables,
        UPGRADE_DAY,
      );
      expect(added(out, savedKeys)).toEqual(c.added);
      // A replay a year later, when the job has ended, still writes nothing.
      expect(
        expectRestoreReplaySafe(
          FILING_STATUS_CONVERTER,
          out,
          new Date("2031-06-15T12:00:00Z"),
        ),
      ).toBe(out);
    });
  });

  it("a marker already saved means done: nothing is filled", () => {
    const tables = installTables({
      people: [{ id: 1, primary: true }],
      jobs: [{ id: 1, person: 1, box: "MFJ" }],
      saved: { [MARKER_KEY]: "settled" },
    });
    const r = FILING_STATUS_CONVERTER.convert(tables, {
      encryptionKey: () => {
        throw new Error("asked for a key");
      },
      upgradeDay: () => UPGRADE_DAY,
    });
    expect(r).toEqual({
      updates: [],
      notes: ["filing status: already settled"],
    });
  });

  it("reads jobs held in the upgrade day's year in the household zone", () => {
    // 2027-12-31 20:00 UTC is 2028 in Tokyo: a job that ended in 2027 isn't held then.
    const tables = installTables({
      people: [{ id: 1, primary: true }],
      jobs: [{ id: 1, person: 1, end: "2027-12-31", box: "MFJ" }],
      saved: { household_timezone: "Asia/Tokyo" },
    });
    const savedKeys = tables["app_settings"]!.length;
    const out = expectRestoreReplaySafe(
      FILING_STATUS_CONVERTER,
      tables,
      new Date("2027-12-31T20:00:00Z"),
    );
    expect(added(out, savedKeys)).toEqual({ marker: "settled" });
  });

  // From the tag before, so the whole restore step runs, on the backup's day.
  it.each(["postgres", "sqlite"] as const)(
    "a %s backup from the tag before restores with its status as a string, and the marker",
    (dialect) => {
      vi.useFakeTimers({ toFake: ["Date"], now: UPGRADE_DAY });
      const before = TAGS[TAGS.indexOf(TAG) - 1]!;
      const {
        retirement_profiles: _p,
        retirement_settings: _s,
        ...rest
      } = installTables(
        {
          people: [{ id: 1, primary: true }],
          jobs: [{ id: 1, person: 1, box: "HOH" }],
        },
        dialect === "sqlite",
      );
      // A PostgreSQL export holds a jsonb string as the string itself.
      if (dialect === "postgres")
        for (const s of rest["app_settings"]!)
          if (typeof s["value"] === "string")
            s["value"] = parsedJson(s["value"]);
      const { tables } = transformFromSource(
        rest,
        { from: before, to: TAG },
        dialect,
        "2027-05-01T00:00:00Z",
      );
      const settings = Object.fromEntries(
        (tables["app_settings"] as { key: string; value: unknown }[]).map(
          (s) => [s.key, s.value],
        ),
      );
      const asStored = (v: string) =>
        dialect === "sqlite" ? JSON.stringify(v) : v;
      expect(settings["tax_filing_status"]).toBe(asStored("HOH"));
      expect(settings[MARKER_KEY]).toBe(asStored("fromW4"));
    },
  );
});
