/**
 * The retirement person-values tag (v0113-retirement-person-values.ts) as the
 * restore step runs it: every person in a profile with a settings row has a
 * per-person row; an empty start age takes the household row's and an empty
 * Social Security amount the person's own settings row's; a replay writes
 * nothing, and a restored settings row loses the four columns.
 */
import { describe, it, expect } from "vitest";
import { RETIREMENT_PERSON_VALUES_CONVERTER } from "@/lib/db/migrate/v0113-retirement-person-values";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { pgJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  ADDED,
  NOTES,
  PEOPLE,
  PERSON_ROWS,
  PROFILES,
  SETTINGS,
  TAG,
  WRITTEN,
} from "./retirement-person-values-cases";

type Tables = Record<string, Record<string, unknown>[]>;
type Row = Record<string, unknown>;
const TAGS = pgJournal.entries.map((e) => e.tag);
const COLUMNS = [
  "retirement_age",
  "end_age",
  "social_security_monthly",
  "ss_start_age",
];

/** A backup's rows as stored before the tag. */
const backup = (): Tables => ({
  people: PEOPLE.map((p) => ({
    id: p.id,
    name: p.name,
    date_of_birth: "1980-01-01",
    is_primary_user: p.primary,
  })),
  retirement_profiles: PROFILES.map((p) => ({ id: p.id, name: p.name })),
  retirement_settings: SETTINGS.map((s) => ({
    id: s.id,
    profile_id: s.profileId,
    person_id: s.personId,
    retirement_age: s.age,
    end_age: s.end,
    social_security_monthly: s.ss,
    ss_start_age: s.start,
  })),
  retirement_profile_people: PERSON_ROWS.map((r) => ({
    id: r.id,
    profile_id: r.profileId,
    person_id: r.personId,
    retirement_age: 60,
    end_age: 95,
    social_security_monthly: r.before.ss,
    ss_start_age: r.before.start,
  })),
});

const personRowsOf = (t: Record<string, unknown[]>) =>
  (t["retirement_profile_people"] ?? []) as Row[];

/** Each case's stored amount and start age, by id. */
const values = (t: Record<string, unknown[]>) =>
  PERSON_ROWS.map((c) => {
    const r = personRowsOf(t).find((p) => p["id"] === c.id);
    return { ss: r?.["social_security_monthly"], start: r?.["ss_start_age"] };
  });

/** The rows the tag added, as (profile, person, ages, amount, start age). */
const added = (t: Record<string, unknown[]>) =>
  personRowsOf(t)
    .filter((r) => !PERSON_ROWS.some((c) => c.id === r["id"]))
    .map((r) => ({
      profileId: r["profile_id"],
      personId: r["person_id"],
      age: r["retirement_age"],
      end: r["end_age"],
      ss: r["social_security_monthly"],
      start: r["ss_start_age"],
    }))
    .sort(
      (a, b) =>
        Number(a.profileId) - Number(b.profileId) ||
        Number(a.personId) - Number(b.personId),
    );

describe("the retirement person-values tag", () => {
  it("adds the missing rows and fills each empty value, and a replay writes nothing", () => {
    const tables = expectRestoreReplaySafe(
      RETIREMENT_PERSON_VALUES_CONVERTER,
      backup(),
    );
    expect(values(tables)).toEqual(PERSON_ROWS.map((c) => c.after));
    expect(added(tables)).toEqual(ADDED);
  });

  it("writes only the rows with an empty value, and counts what it did", () => {
    const r = RETIREMENT_PERSON_VALUES_CONVERTER.convert(backup());
    expect(r.updates.map((u) => u.id)).toEqual(WRITTEN);
    expect(r.inserts).toHaveLength(ADDED.length);
    expect(r.notes).toEqual(NOTES);
  });

  it("an own settings row whose amount holds no number fills nothing", () => {
    const tables = backup();
    const own = tables["retirement_settings"]!.find((s) => s["id"] === 901)!;
    own["social_security_monthly"] = "abc";
    const r = RETIREMENT_PERSON_VALUES_CONVERTER.convert(tables);
    expect(r.updates.find((u) => u.id === 1001)?.set).toEqual({
      ss_start_age: 67,
    });
  });

  it("settings rows without the columns (after the tag) write nothing", () => {
    const tables = backup();
    for (const row of tables["retirement_settings"]!)
      for (const column of COLUMNS) delete row[column];
    const r = RETIREMENT_PERSON_VALUES_CONVERTER.convert(tables);
    expect(r.updates).toEqual([]);
    expect(r.inserts).toBeUndefined();
  });

  it("a backup from before the tag restores converted, without the columns", () => {
    const before = TAGS[TAGS.indexOf(TAG) - 1]!;
    const { tables } = transformBackupToCurrentSchema(backup(), before, TAG);
    // The v0.12.2 tag then turns each amount into the full-age amount that pays it.
    const restored = PERSON_ROWS.map((c) => {
      const r = personRowsOf(tables).find((p) => p["id"] === c.id)!;
      return { pia: r["social_security_pia"], start: r["ss_start_age"] };
    });
    expect(restored.map((r) => r.start)).toEqual(
      PERSON_ROWS.map((c) => c.after.start),
    );
    // Full retirement age 67: ÷ 1 at 67, ÷ 1.24 at 70, ÷ 0.933333 at 66.
    expect(restored.map((r) => r.pia ?? null)).toEqual([
      "1800.00",
      "2096.77",
      null,
      null,
      "2142.86",
    ]);
    expect(added(tables)).toEqual(ADDED.map((r) => ({ ...r, ss: undefined })));
    for (const row of personRowsOf(tables))
      expect(row).not.toHaveProperty("social_security_monthly");
    for (const row of tables["retirement_settings"]!)
      for (const column of COLUMNS) expect(row).not.toHaveProperty(column);
  });

  it("a backup from the tag on, with a settings row and no per-person row, restores with no row added", () => {
    const tables = backup();
    for (const row of tables["retirement_settings"]!)
      for (const column of COLUMNS) delete row[column];
    tables["retirement_profile_people"] = [];
    const { tables: restored } = transformBackupToCurrentSchema(
      tables,
      TAG,
      TAG,
    );
    expect(personRowsOf(restored)).toEqual([]);
  });
});
