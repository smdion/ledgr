/**
 * The FI target spending tag as the restore step sees it: columns with no
 * converter, so a backup from before the tag passes through without them, and
 * the restore's insert leaves each profile to the column's default (Today's
 * Budget) and each finalized year's FI target and its spending empty; a backup
 * with the columns keeps them as saved.
 */
import { describe, it, expect } from "vitest";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";

const TAG = "0046_v0113_fi_spending";
const TAGS = pgJournal.entries.map((e) => e.tag);

/** Two invented profiles and one invented finalized year. */
const PROFILES = [
  { id: 61, name: "Invented early", tax_params_year: null, fi_rate: "0.04" },
  { id: 62, name: "Invented late", tax_params_year: null, fi_rate: null },
];
const YEARS = [{ id: 81, year_end_date: "2024-12-31", cash: "1200.00" }];

const restore = (tables: Record<string, Record<string, unknown>[]>) =>
  transformBackupToCurrentSchema(
    structuredClone(tables),
    TAGS[TAGS.indexOf(TAG) - 1]!,
    TAGS.at(-1)!,
  ).tables;

describe("the FI target spending tag", () => {
  it("is the journal's tag after the FI rate tag in both dialects, with no converter", () => {
    expect(TAGS.indexOf(TAG)).toBe(TAGS.indexOf("0045_v0113_fi_rate") + 1);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAG)).toEqual([]);
  });

  it("a backup from before the tag passes through without the columns, for the defaults to fill", () => {
    const tables = restore({
      retirement_profiles: PROFILES,
      net_worth_annual: YEARS,
    });
    expect(tables["retirement_profiles"]).toEqual(PROFILES);
    expect(tables["net_worth_annual"]).toEqual(YEARS);
  });

  it("a backup with the columns keeps each profile's choice and each year's record as saved", () => {
    const profiles = PROFILES.map((p) => ({
      ...p,
      fi_spending: p.id === 61 ? "retirement_budget" : "todays_budget",
    }));
    const years = YEARS.map((y) => ({
      ...y,
      fi_target: "1500000.00",
      fi_spending: "retirement_budget",
    }));
    const tables = restore({
      retirement_profiles: profiles,
      net_worth_annual: years,
    });
    expect(tables["retirement_profiles"]).toEqual(profiles);
    expect(tables["net_worth_annual"]).toEqual(years);
  });
});
