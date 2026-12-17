/**
 * The FI rate tag (v0113-fi-rate.ts) as the restore step runs it: each
 * Retirement Profile's FI rate takes its household settings row's Initial
 * Withdrawal Rate; a rate already set stays, and a replay writes nothing.
 */
import { describe, it, expect } from "vitest";
import { FI_RATE_CONVERTER, FI_RATE_TAG } from "@/lib/db/migrate/v0113-fi-rate";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { expectRestoreReplaySafe } from "./converter-replay";
import { AFTER, PEOPLE, PROFILES, SETTINGS, TAG } from "./fi-rate-cases";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const TAGS = pgJournal.entries.map((e) => e.tag);

/** A backup's rows as stored before the tag. */
type Setting = Omit<(typeof SETTINGS)[number], "withdrawalRate"> & {
  withdrawalRate: unknown;
};
const backup = (
  settings: readonly Setting[] = SETTINGS,
  profiles: Row[] = PROFILES,
): Tables => ({
  people: PEOPLE.map((p) => ({
    id: p.id,
    name: p.name,
    is_primary_user: p.primary,
  })),
  retirement_profiles: profiles.map((p) => ({ ...p })),
  retirement_settings: settings.map((s) => ({
    id: s.id,
    profile_id: s.profileId,
    person_id: s.personId,
    retirement_age: 60,
    end_age: 95,
    withdrawal_rate: s.withdrawalRate,
  })),
});

const rates = (t: Record<string, unknown[]>) =>
  (t["retirement_profiles"] as Row[]).map((p) =>
    p["fi_rate"] == null ? null : Number(p["fi_rate"]),
  );

describe("the FI rate tag", () => {
  it("is the journal's last tag in both dialects, its converter after the SQL", () => {
    expect(FI_RATE_TAG).toBe(TAG);
    expect(TAGS.indexOf(TAG)).toBe(
      TAGS.indexOf("0044_v0113_drop_whatif_refinance") + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([FI_RATE_CONVERTER]);
    expect(FI_RATE_CONVERTER.runs).toBe("afterSql");
  });

  it("copies the household row's rate: the primary person's, else the lowest id's; none stays null", () => {
    const tables = expectRestoreReplaySafe(FI_RATE_CONVERTER, backup());
    expect(rates(tables)).toEqual(AFTER);
  });

  it("counts what it wrote", () => {
    const r = FI_RATE_CONVERTER.convert(backup());
    expect(r.updates.map((u) => u.id)).toEqual([1, 2]);
    expect(r.notes).toEqual([
      "2 Retirement profiles take their FI rate from the Initial Withdrawal Rate",
    ]);
  });

  it("keeps a rate already set", () => {
    const profiles = PROFILES.map((p) => ({
      ...p,
      fi_rate: p.id === 1 ? "0.03" : null,
    }));
    const tables = expectRestoreReplaySafe(
      FI_RATE_CONVERTER,
      backup(SETTINGS, profiles),
    );
    expect(rates(tables)).toEqual([0.03, ...AFTER.slice(1)]);
  });

  it("leaves a rate that isn't a number at the default, with a note", () => {
    for (const withdrawalRate of ["lots", "", "  ", "4%"]) {
      const r = FI_RATE_CONVERTER.convert(
        backup([{ ...SETTINGS[1]!, withdrawalRate }]),
      );
      expect(r.updates).toEqual([]);
      expect(r.notes).toEqual([
        "0 Retirement profiles take their FI rate from the Initial Withdrawal Rate",
        "FI rate left at the default 4%: profile 1 holds an Initial Withdrawal Rate that isn't a number",
      ]);
    }
  });

  it("copies a stored number, and decimal text without its spaces", () => {
    for (const [withdrawalRate, fiRate] of [
      [0.035, "0.035"],
      [" 0.040000 ", "0.040000"],
    ] as const) {
      const r = FI_RATE_CONVERTER.convert(
        backup([{ ...SETTINGS[1]!, withdrawalRate }]),
      );
      expect(r.updates).toEqual([
        { table: "retirement_profiles", id: 1, set: { fi_rate: fiRate } },
      ]);
    }
  });

  it("a backup from before the tag restores converted", () => {
    const before = TAGS[TAGS.indexOf(TAG) - 1]!;
    const { tables } = transformBackupToCurrentSchema(
      backup(),
      before,
      TAGS.at(-1)!,
    );
    expect(rates(tables)).toEqual(AFTER);
  });
});
