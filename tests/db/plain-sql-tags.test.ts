/**
 * The tags with no converter, as the restore step sees them: a backup from
 * before each tag passes through as saved, for the restore's insert to leave
 * a new column to its default; a backup holding the tag's columns keeps them.
 * Limit value (0025, a wider column), Part D (0032) and FI target spending (0046).
 */
import { describe, it, expect } from "vitest";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { pgJournal } from "../helpers/release-journals";

const TAGS = pgJournal.entries.map((e) => e.tag);
type Tables = Record<string, Record<string, unknown>[]>;

/** `tables` restored from a backup taken just before `tag`, each read back. */
function restoreFromBefore(tag: string, tables: Tables) {
  const restored = transformBackupToCurrentSchema(
    structuredClone(tables),
    TAGS[TAGS.indexOf(tag) - 1]!,
    TAGS.at(-1)!,
  ).tables;
  return Object.fromEntries(
    Object.keys(tables).map((name) => [name, restored[name]]),
  );
}

/** Invented adults. */
const PEOPLE = [
  { id: 71, name: "Invented Ann", date_of_birth: "1960-05-01" },
  { id: 72, name: "Invented Ben", date_of_birth: "1962-08-15" },
  { id: 73, name: "Invented Cal", date_of_birth: "1990-02-10" },
];
/** Limits Ledgr uses, with invented values: a rate, a dollar limit and one over $999,999.999999. */
const LIMITS = [
  {
    id: 1,
    tax_year: 2026,
    limit_type: "supplemental_mandatory_rate",
    value: "0.370000",
  },
  { id: 2, tax_year: 2026, limit_type: "ira_limit", value: "23500.00" },
  {
    id: 3,
    tax_year: 2026,
    limit_type: "supplemental_mandatory_threshold",
    value: "1000000.000000",
  },
];
/** Two invented profiles and one invented finalized year. */
const PROFILES = [
  { id: 61, name: "Invented early", tax_params_year: null, fi_rate: "0.04" },
  { id: 62, name: "Invented late", tax_params_year: null, fi_rate: null },
];
/** `tables` as restored: the active-profile tag marks the first Retirement Profile. */
const withActive = (tables: Tables): Tables =>
  tables["retirement_profiles"]
    ? {
        ...tables,
        retirement_profiles: tables["retirement_profiles"].map((p) => ({
          ...p,
          is_active: p["id"] === 61,
        })),
      }
    : tables;
const YEARS = [{ id: 81, year_end_date: "2024-12-31", cash: "1200.00" }];

/** Each tag: its rows from before it, and (where it adds columns) the same
 *  rows holding them. */
const CASES: { tag: string; before: Tables; holding?: Tables }[] = [
  // $1,000,000 included: an older SQLite install could hold it.
  { tag: "0025_v0112_limit_value", before: { contribution_limits: LIMITS } },
  {
    tag: "0032_v0112_part_d",
    before: { people: PEOPLE },
    holding: {
      people: PEOPLE.map((p) => ({ ...p, medicare_part_d: p.id === 71 })),
    },
  },
  {
    tag: "0046_v0113_fi_spending",
    before: { retirement_profiles: PROFILES, net_worth_annual: YEARS },
    holding: {
      retirement_profiles: PROFILES.map((p) => ({
        ...p,
        fi_spending: p.id === 61 ? "retirement_budget" : "todays_budget",
      })),
      net_worth_annual: YEARS.map((y) => ({
        ...y,
        fi_target: "1500000.00",
        fi_spending: "retirement_budget",
      })),
    },
  },
];

describe("a tag with no converter", () => {
  it.each(CASES)(
    "$tag: a backup from before it restores as saved",
    ({ tag, before }) => {
      expect(restoreFromBefore(tag, before)).toEqual(withActive(before));
    },
  );

  it.each(CASES.filter((c) => c.holding))(
    "$tag: a backup holding its columns keeps them as saved",
    ({ tag, holding }) => {
      expect(restoreFromBefore(tag, holding!)).toEqual(withActive(holding!));
    },
  );
});
