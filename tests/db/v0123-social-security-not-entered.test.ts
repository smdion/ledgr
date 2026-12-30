/**
 * Tag 0013: a stored $0 of Social Security becomes "not entered" once. A backup from before the tag
 * restores the same way; one taken at the tag keeps its $0, which someone typed. The real migrator
 * runs the SQL on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";

const TAG = "0013_v0123_social_security_not_entered";

const restored = (from: string, dialect: "sqlite" | "postgres") => {
  const rows = ["0", "0.00", 0, "1800.00", null].map((amount, i) => ({
    id: i + 1,
    profile_id: 1,
    person_id: i + 1,
    retirement_age: 65,
    end_age: 95,
    social_security_pia: amount,
    ss_start_age: 67,
  }));
  const { tables } = transformFromSource(
    { retirement_profile_people: rows },
    { from, to: pgJournal.entries.at(-1)!.tag },
    dialect,
    "2026-12-15T12:00:00.000Z",
  );
  return (tables["retirement_profile_people"] as Record<string, unknown>[]).map(
    (r) => r["social_security_pia"],
  );
};

describe("the Social Security not entered tag", () => {
  it("is in both journals", () => {
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
  });

  it.each(["sqlite", "postgres"] as const)(
    "a %s backup from before it restores each $0 as not entered, and keeps the rest",
    (dialect) => {
      expect(
        restored("0012_v0122_one_social_security_amount", dialect),
      ).toEqual([null, null, null, "1800.00", null]);
    },
  );

  it.each(["sqlite", "postgres"] as const)(
    "a %s backup taken at it keeps a typed $0",
    (dialect) => {
      const amounts = restored(TAG, dialect);
      expect(amounts.slice(0, 3).map(Number)).toEqual([0, 0, 0]);
      expect(amounts.slice(0, 3)).not.toContain(null);
      expect(amounts.slice(3)).toEqual(["1800.00", null]);
    },
  );
});
