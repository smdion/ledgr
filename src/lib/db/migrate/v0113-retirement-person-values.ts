/** The retirement person-values tag, live and on restore: each person in a profile with a settings
 *  row keeps their retirement ages, Social Security amount and start age on their per-person row
 *  only, before the settings copies go. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Row, type Update } from "./converter-rows";
import {
  householdRows,
  primaryPersonId,
  rowsOf,
} from "./v0112-retirement-one-source";

/** The retirement person-values tag. */
export const RETIREMENT_PERSON_VALUES_TAG =
  "0037_v0113_retirement_person_values";

const SETTINGS = "retirement_settings";
const PERSON_ROWS = "retirement_profile_people";
const SS_AMOUNT = "social_security_monthly";
const SS_START_AGE = "ss_start_age";

/** The settings columns the tag drops. */
const DROPPED_COLUMNS = [
  "retirement_age",
  "end_age",
  SS_AMOUNT,
  SS_START_AGE,
] as const;

const pairKey = (profileId: unknown, personId: unknown) =>
  `${String(profileId)}:${String(personId)}`;

/** A person's own settings row's amount, when it holds a number: never another person's. */
const ownAmount = (own: Row | undefined) =>
  own && Number.isFinite(parseFloat(String(own[SS_AMOUNT])))
    ? own[SS_AMOUNT]
    : null;

// Gated on structure: settings rows that still hold the start-age column.
// After the SQL the column is gone, so a replay writes nothing.
export const RETIREMENT_PERSON_VALUES_CONVERTER = {
  tables: ["people", "retirement_profiles", SETTINGS, PERSON_ROWS],
  runs: "beforeSql",
  rowCounts: { grows: [PERSON_ROWS] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const people = [...rowsOf(tables, "people")].sort(
      (a, b) => Number(a["id"]) - Number(b["id"]),
    );
    const profiles = new Set(
      rowsOf(tables, "retirement_profiles").map((p) => p["id"]),
    );
    const settings = rowsOf(tables, SETTINGS).filter(
      (s) => !isEmpty(s["profile_id"]) && SS_START_AGE in s,
    );
    const own = new Map(
      settings.map((s) => [pairKey(s["profile_id"], s["person_id"]), s]),
    );
    const personRows = new Map(
      rowsOf(tables, PERSON_ROWS).map((r) => [
        pairKey(r["profile_id"], r["person_id"]),
        r,
      ]),
    );
    const updates: Update[] = [];
    const inserts: { table: string; row: Row }[] = [];
    let startAges = 0;
    let amounts = 0;
    const households = householdRows(settings, primaryPersonId(people));
    for (const [profileId, household] of households) {
      if (!profiles.has(profileId)) continue;
      for (const person of people) {
        const key = pairKey(profileId, person["id"]);
        const amount = ownAmount(own.get(key));
        const row = personRows.get(key);
        if (!row) {
          // What the engine read for them: the household row's ages and start age.
          inserts.push({
            table: PERSON_ROWS,
            row: {
              profile_id: profileId,
              person_id: person["id"],
              retirement_age: household["retirement_age"],
              end_age: household["end_age"],
              [SS_AMOUNT]: amount,
              social_security_pia: null,
              [SS_START_AGE]: household[SS_START_AGE] ?? null,
              rule_of_55_override: null,
              salary_annual_increase: null,
            },
          });
          continue;
        }
        const set: Row = {};
        if (isEmpty(row[SS_START_AGE]) && !isEmpty(household[SS_START_AGE])) {
          set[SS_START_AGE] = household[SS_START_AGE];
          startAges++;
        }
        if (isEmpty(row[SS_AMOUNT]) && amount !== null) {
          set[SS_AMOUNT] = amount;
          amounts++;
        }
        if (Object.keys(set).length > 0)
          updates.push({ table: PERSON_ROWS, id: Number(row["id"]), set });
      }
    }
    const noProfile = rowsOf(tables, SETTINGS).filter(
      (s) => isEmpty(s["profile_id"]) && SS_START_AGE in s,
    ).length;
    return {
      updates,
      ...(inserts.length > 0 && { inserts }),
      notes: [
        `${inserts.length} per-person retirement rows added, ${startAges} Social Security start ages and ${amounts} amounts filled from the settings rows`,
        ...(noProfile > 0
          ? [
              `${noProfile} settings rows with no profile lose their ages and Social Security`,
            ]
          : []),
      ],
    };
  },
} as const;

/** Restore, after every converter has read them: an older backup's settings rows lose the
 *  person's retirement values. */
export function dropRetirementSettingsPersonValues(
  tables: Record<string, unknown[]>,
): void {
  for (const row of rowsOf(tables, SETTINGS))
    for (const column of DROPPED_COLUMNS) delete row[column];
}
