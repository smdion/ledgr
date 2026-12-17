/** The filing-status tag, live and on restore: an install with no saved
 *  return status gets the W-4 box this year's figures read in its place,
 *  marked for the household to confirm; every install gets the marker. */
// No import from migration-converters.ts, which registers this one.
import {
  asBool,
  isRow,
  jsonObject,
  parsedJson,
  type ConverterContext,
  type Row,
} from "./converter-rows";
import type { RowInsert } from "./converter-writes";
import {
  householdRows,
  primaryPersonId,
  rowsOf,
} from "./v0112-retirement-one-source";
import { householdZone, yearIn } from "./v0112-bonus-year";
import { refusedFields } from "./v0106-salary-entries";
import { storedRowId } from "../../utils/stored-integer";

/** The filing-status tag. */
export const FILING_STATUS_TAG = "0040_v0113_filing_status";

/** The keys and closed sets as of this tag. */
const STATUS_KEY = "tax_filing_status";
export const FILING_STATUS_UPGRADE_KEY = "tax_filing_status_upgrade";
/** The marker's values: the status was filled from a W-4 and isn't confirmed
 *  yet, or there is nothing to confirm. */
export const FILING_STATUS_UPGRADE_AT_TAG = ["fromW4", "settled"] as const;
/** The marker a writer of current data stores beside a status it saves (or
 *  none): every install holds the marker, so this tag passes over its data. */
export const SETTLED_MARKER = {
  key: FILING_STATUS_UPGRADE_KEY,
  value: "settled",
} as const;
const ACTIVE_SALARY_KEY = "active_salary_profile_id";
const ACTIVE_RETIREMENT_KEY = "active_retirement_profile_id";
const RETURN_STATUSES: readonly unknown[] = ["MFJ", "Single", "HOH", "QSS"];
const W4_STATUSES: readonly unknown[] = ["MFJ", "Single", "HOH"];

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

/** A setting's value: JSON text (SQLite, or a converter's read of a jsonb
 *  string) parsed, else the value itself. */
const settingValue = (settings: readonly Row[], key: string) => {
  const row = settings.find((s) => s["key"] === key);
  return row && parsedJson(row["value"]);
};

/** The active Retirement Profile's own status, as resolveRetirementProfileIdFrom
 *  and pickProfileSettingsRow find it; null for Auto or a value this tag doesn't know. */
function profileStatus(
  tables: Tables,
  settings: readonly Row[],
  primary: unknown,
) {
  const ids = rowsOf(tables, "retirement_profiles").map((p) => Number(p["id"]));
  const configured = storedRowId(
    settingValue(settings, ACTIVE_RETIREMENT_KEY),
    null,
  );
  const active =
    ids.length === 0
      ? null
      : configured !== null && ids.includes(configured)
        ? configured
        : Math.min(...ids);
  const row = householdRows(rowsOf(tables, "retirement_settings"), primary).get(
    active,
  );
  const status = row?.["filing_status"];
  return RETURN_STATUSES.includes(status) ? status : null;
}

/** The W-4 box this tag stores: the primary person first, then by id;
 *  each one's non-speculative jobs held in `year`, current ones first, then
 *  the latest ended, then by id; the active Salary Profile's readable entry. */
function w4Box(
  tables: Tables,
  settings: readonly Row[],
  primary: unknown,
  year: number,
) {
  const activeId = storedRowId(settingValue(settings, ACTIVE_SALARY_KEY), null);
  const profile = rowsOf(tables, "salary_profiles").find(
    (p) => Number(p["id"]) === activeId,
  );
  const salaries = profile ? jsonObject(profile["salaries"]) : null;
  if (!salaries) return null;
  const yearStart = `${year}-01-01`;
  const people = rowsOf(tables, "people")
    .map((p) => p["id"])
    .sort(
      (a, b) =>
        Number(a !== primary) - Number(b !== primary) || Number(a) - Number(b),
    );
  const jobs = rowsOf(tables, "jobs")
    .filter(
      (j) =>
        asBool(j["is_speculative"]) === false &&
        (j["end_date"] == null || String(j["end_date"]) >= yearStart),
    )
    .sort(
      (a, b) =>
        Number(a["end_date"] != null) - Number(b["end_date"] != null) ||
        String(b["end_date"] ?? "").localeCompare(
          String(a["end_date"] ?? ""),
        ) ||
        Number(a["id"]) - Number(b["id"]),
    );
  for (const person of people)
    for (const job of jobs.filter((j) => j["person_id"] === person)) {
      const entry = salaries[String(job["id"])];
      // An entry the entry shape refuses reads as none, as checkSalaryEntries reads it.
      if (!isRow(entry) || refusedFields({ entry }).length > 0) continue;
      const box = entry["w4FilingStatus"];
      if (W4_STATUSES.includes(box)) return box;
    }
  return null;
}

/** An app setting row, its value as JSON text: the form a converter reads a
 *  jsonb string in, which each path stores as that string. */
const setting = (key: string, value: unknown): RowInsert => ({
  table: "app_settings",
  row: { key, value: JSON.stringify(value) },
});

/** The marker row, its value from this tag's closed set. */
const marker = (value: (typeof FILING_STATUS_UPGRADE_AT_TAG)[number]) =>
  setting(FILING_STATUS_UPGRADE_KEY, value);

/** What the run did: the marker alone, and its one note. */
const settledOnly = (note: string) => ({
  updates: [],
  inserts: [marker("settled")],
  notes: [`filing status: ${note}`],
});

// Gated on structure: a missing marker row. Every run that finds none writes
// one, so a replay finds it and writes nothing. A saved status, readable or
// not, stays as stored.
export const FILING_STATUS_CONVERTER = {
  tables: [
    "app_settings",
    "people",
    "jobs",
    "salary_profiles",
    "retirement_profiles",
    "retirement_settings",
  ],
  runs: "afterSql",
  rowCounts: { grows: ["app_settings"] },
  convert: (tables: Tables, context: ConverterContext) => {
    const settings = rowsOf(tables, "app_settings");
    if (settings.some((s) => s["key"] === FILING_STATUS_UPGRADE_KEY))
      return { updates: [], notes: ["filing status: already settled"] };
    const saved = settings.find((s) => s["key"] === STATUS_KEY);
    if (saved)
      return settledOnly(
        RETURN_STATUSES.includes(parsedJson(saved["value"]))
          ? "the saved one kept"
          : "a saved one this version can't read kept, so it reads as none",
      );
    const primary = primaryPersonId(rowsOf(tables, "people"));
    const year = yearIn(context.upgradeDay(), householdZone(settings));
    const box = w4Box(tables, settings, primary, year);
    if (box === null) return settledOnly(`none saved, no W-4 in ${year}`);
    // The W-4 stood in only where the active profile is Auto or unreadable.
    if (profileStatus(tables, settings, primary) !== null)
      return settledOnly(
        "none saved; the active Retirement Profile has its own status, so none filled",
      );
    return {
      updates: [],
      inserts: [setting(STATUS_KEY, box), marker("fromW4")],
      notes: ["filing status: filled from the W-4, to confirm"],
    };
  },
} as const;
