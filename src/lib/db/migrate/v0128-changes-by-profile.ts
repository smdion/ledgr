/** The Changes by year tag, live and on restore: a salary, contribution or withdrawal change that
 *  was the whole household's becomes every Retirement Profile's own copy, so each plan reads the
 *  rows it read before. */
// No import from migration-converters.ts, which registers this one.
import { ConverterRefusal } from "./converter-refusal";
import { isEmpty, type Row } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

export const CHANGES_BY_PROFILE_TAG = "0025_v0128_changes_by_profile";

const PROFILES = "retirement_profiles";
const SALARIES = "retirement_salary_overrides";
const SETS = "projection_overrides";
const CHANGES = [SALARIES, SETS] as const;
const REFUSAL = "planWouldMove";

/** The sets a plan reads, as this shipped. The third kind, the Brokerage page's planned events, is
 *  in none, so no profile owns it. */
const PLAN_SETS: readonly unknown[] = ["accumulation", "decumulation"];
const isPlanChange = (table: string, row: Row) =>
  table === SALARIES || PLAN_SETS.includes(row["override_type"]);
const isHouseholdWide = (row: Row) => isEmpty(row["profile_id"]);

// Gated on a change without a profile: this version saves none, so a replay writes nothing. The
// copies are the old rows unchanged, so nothing is kept beside them for a repair.
export const CHANGES_BY_PROFILE_CONVERTER = {
  tables: [PROFILES, ...CHANGES],
  runs: "afterSql",
  rowCounts: { grows: CHANGES },
  refusals: {
    [REFUSAL]: {
      problem:
        "Each Retirement Profile now has its own Changes by year, and some profile's plan would get a change it didn't have",
      upgradeFix:
        "Start the previous Ledgr image (safe: nothing was committed) and report this message with its row numbers. There is nothing for you to correct in Ledgr.",
      restoreFix:
        "Keep the backup, use the Ledgr version that made it, and report this message with its row numbers. There is nothing for you to correct in Ledgr.",
    },
  },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const [first, ...others] = rowsOf(tables, PROFILES)
      .map((p) => Number(p["id"]))
      .sort((a, b) => a - b);
    const changes = CHANGES.map((table) => {
      const rows = rowsOf(tables, table).filter((r) => isPlanChange(table, r));
      return {
        table,
        ...Object.groupBy(rows, (r) =>
          isHouseholdWide(r) ? "household" : "owned",
        ),
      };
    });
    const household = changes.flatMap(({ table, household: rows = [] }) =>
      rows.map((row) => ({ table, row })),
    );
    if (household.length === 0) return { updates: [], notes: [] };
    // Without a profile there is no plan, so no plan reads them.
    if (first === undefined)
      return {
        updates: [],
        notes: [
          `changes by year left without a Retirement Profile, unread: ${household.length}`,
        ],
      };
    // A profile with changes of its own didn't read the household's, or reads both.
    if (changes.some(({ owned }) => owned !== undefined))
      throw new ConverterRefusal(
        REFUSAL,
        Object.fromEntries(
          changes.map(({ table, household: rows = [] }) => [
            table,
            rows.map((r) => Number(r["id"])),
          ]),
        ),
      );
    return {
      updates: household.map(({ table, row }) => ({
        table,
        id: Number(row["id"]),
        set: { profile_id: first },
      })),
      inserts: others.flatMap((profileId) =>
        household.map(({ table, row: { id: _, ...row } }) => ({
          table,
          row: { ...row, profile_id: profileId },
        })),
      ),
      notes: [
        `changes by year: ${household.length} household-wide rows copied onto each of ${others.length + 1} Retirement Profiles`,
      ],
    };
  },
} as const;
