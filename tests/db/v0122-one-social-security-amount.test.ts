/**
 * The one-Social-Security-amount tag (v0122-one-social-security-amount.ts) as the restore step runs
 * it: each typed Benefit becomes the full-age amount that pays the same, nobody's own benefit moves
 * by more than 8 cents a year, and a replay writes nothing. The real migrator runs the same rows on
 * both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { ONE_SOCIAL_SECURITY_AMOUNT_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0122-one-social-security-amount";
import {
  convertBackup,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { MigrationRefusal } from "@/lib/db/migrate/converter-refusal";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER,
  AFTER_ALL,
  amounts,
  CASES,
  PEOPLE,
  PERSON_ROWS,
  PROFILES,
  SETTINGS,
  TAG,
} from "./social-security-amount-cases";

type Row = Record<string, unknown>;
const HEAD = pgJournal.entries.at(-1)!.tag;

const backup = (): Record<string, Row[]> => ({
  people: PEOPLE.map((p) => ({ ...p })),
  retirement_profiles: PROFILES.map((p) => ({ ...p })),
  retirement_settings: SETTINGS.map((s) => ({ ...s })),
  retirement_profile_people: PERSON_ROWS.map((r) => ({ ...r })),
});
const personRows = (tables: Record<string, unknown[]>) =>
  tables["retirement_profile_people"] as Row[];

describe("the one-Social-Security-amount tag", () => {
  it("is in both journals, with its converter before the SQL", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTER);
    expect(CONVERTER.runs).toBe("beforeSql");
  });

  it("each stored case becomes its one amount, and a replay writes nothing after the column goes", () => {
    const tables = backup();
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(amounts(personRows(tables))).toEqual(AFTER);
    for (const row of personRows(tables)) delete row["social_security_monthly"];
    expectRestoreReplaySafe(CONVERTER, tables);
    expect(amounts(personRows(tables))).toEqual(AFTER);
    expect(CONVERTER.convert(tables).updates).toEqual([]);
  });

  it("a run over its own rows before the column goes changes nothing more", () => {
    const tables = expectRestoreReplaySafeOnceConverted();
    expect(amounts(personRows(tables))).toEqual(AFTER);
  });

  it("nobody's own benefit moves by more than 8 cents a year", () => {
    for (const c of CASES.filter((x) => x.paid !== null)) {
      const now = Number(c.after) * c.share * 12;
      expect(Math.abs(now - c.paid! * 12), `row ${c.id}`).toBeLessThanOrEqual(
        0.08,
      );
    }
  });

  it("logs counts, never an amount", () => {
    expect(CONVERTER.convert(backup()).notes).toEqual([
      "8 Social Security benefits converted to the amount at full retirement age",
    ]);
  });

  it("a Benefit that isn't a number reads as not set, as it did, and is counted", () => {
    const tables = backup();
    personRows(tables)[0]!["social_security_monthly"] = "abc";
    const { updates, notes } = CONVERTER.convert(tables);
    expect(updates.find((u) => u.id === 11)).toBeUndefined();
    expect(notes[1]).toBe("1 benefits that aren't a number are now not set");
  });

  it("refuses a benefit whose person is missing, naming the row and not the amount", () => {
    const tables = backup();
    tables["people"] = tables["people"]!.filter((p) => p["id"] !== 2);
    const before = structuredClone(tables);
    const run = () => convertBackup(tables, MIGRATION_CONVERTERS, TAG);
    expect(run).toThrow(MigrationRefusal);
    expect(run).toThrow(/rows: retirement_profile_people 12, 42/);
    expect(run).not.toThrow(/1200|2500/);
    expect(tables).toEqual(before);
  });

  it.each([
    ["0000_v0114_initial_schema", "sqlite"],
    ["0011_v0121_after_tax_contribution", "sqlite"],
    ["0000_v0114_initial_schema", "postgres"],
    ["0011_v0121_after_tax_contribution", "postgres"],
  ] as const)(
    "a backup from %s (%s) restores with the one amount and no Benefit",
    (from, dialect) => {
      const { tables } = transformFromSource(
        backup(),
        { from, to: HEAD },
        dialect,
        "2026-06-15T12:00:00.000Z",
      );
      expect(amounts(personRows(tables))).toEqual(AFTER_ALL);
      for (const row of personRows(tables))
        expect(row).not.toHaveProperty("social_security_monthly");
    },
  );
});

/** The converter run twice more over its own output while the column is still there: a converted
 *  amount above $0 is kept, and a $0 or missing one comes out the same. */
function expectRestoreReplaySafeOnceConverted() {
  const tables = backup();
  for (let pass = 0; pass < 3; pass++)
    convertBackup(tables, MIGRATION_CONVERTERS, TAG);
  return tables;
}
