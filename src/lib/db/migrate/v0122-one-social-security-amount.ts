/** The one-Social-Security-amount tag, live and on restore: a typed "Benefit" (paid at the
 *  person's start age, never adjusted) becomes the benefit at full retirement age that pays the
 *  same at that age, before its column goes. */
// No import from migration-converters.ts, which registers this one.
import {
  fraBirthYear,
  fullRetirementStartAge,
  getClaimingAdjustmentMultiplier,
  getFullRetirementAge,
} from "../../config/social-security";
import { ConverterRefusal } from "./converter-refusal";
import { isEmpty, type Update } from "./converter-rows";
import {
  householdRows,
  pairKey,
  primaryPersonId,
  rowsOf,
} from "./v0112-retirement-one-source";

/** The one-Social-Security-amount tag. */
export const ONE_SOCIAL_SECURITY_AMOUNT_TAG =
  "0012_v0122_one_social_security_amount";

const PEOPLE = "people";
const SETTINGS = "retirement_settings";
const PERSON_ROWS = "retirement_profile_people";
const BENEFIT = "social_security_monthly";
const FULL_AGE_AMOUNT = "social_security_pia";
const START_AGE = "ss_start_age";

/** A stored amount as a number; null for none, or for text a save would refuse (the test
 *  `zDecimal` makes; Zod stays out of the migrator's bundle). */
const amountOf = (value: unknown): number | null =>
  !isEmpty(value) &&
  String(value).trim() !== "" &&
  Number.isFinite(Number(value))
    ? Number(value)
    : null;

/** The share of the full-age amount the law pays a person who starts at `startAge` (none
 *  stored: the first whole age at or after their full retirement age, as the plan reads it). */
function shareAtStart(dateOfBirth: string, startAge: unknown): number {
  const years = isEmpty(startAge)
    ? fullRetirementStartAge(dateOfBirth)
    : Number(startAge);
  return getClaimingAdjustmentMultiplier(
    getFullRetirementAge(fraBirthYear(dateOfBirth)),
    years * 12,
  );
}

// Gated on structure: a row that still holds the Benefit column. After the SQL the column is
// gone, so a replay writes nothing. A full-age amount above $0 won over the Benefit in every
// reader, so it is kept; one of $0 or less read as not set, so the Benefit decides.
export const ONE_SOCIAL_SECURITY_AMOUNT_CONVERTER = {
  tables: [PEOPLE, SETTINGS, PERSON_ROWS],
  runs: "beforeSql",
  refusals: {
    noPerson: {
      problem:
        "A Social Security benefit is stored for a person who isn't in the People list, so it can't be converted",
      upgradeFix:
        "Start the earlier version, clear that benefit or remove that person's retirement settings, then upgrade again.",
      restoreFix: "Restore a backup that holds every person.",
    },
  },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const people = rowsOf(tables, PEOPLE);
    const born = new Map(people.map((p) => [p["id"], p["date_of_birth"]]));
    // A person with no start age of their own starts at the household person's, as the plan reads it.
    const household = householdRows(
      rowsOf(tables, SETTINGS).filter((s) => !isEmpty(s["profile_id"])),
      primaryPersonId(people),
    );
    const rows = rowsOf(tables, PERSON_ROWS);
    const startAges = new Map(
      rows.map((r) => [pairKey(r["profile_id"], r["person_id"]), r[START_AGE]]),
    );
    const updates: Update[] = [];
    const unknown: number[] = [];
    let converted = 0;
    let unreadable = 0;
    for (const row of rows) {
      if (!(BENEFIT in row)) continue;
      if ((amountOf(row[FULL_AGE_AMOUNT]) ?? 0) > 0) continue;
      const id = Number(row["id"]);
      const benefit = amountOf(row[BENEFIT]);
      if (benefit === null) {
        if (!isEmpty(row[BENEFIT])) unreadable++;
        if (!isEmpty(row[FULL_AGE_AMOUNT]))
          updates.push({
            table: PERSON_ROWS,
            id,
            set: { [FULL_AGE_AMOUNT]: null },
          });
        continue;
      }
      const dateOfBirth = born.get(row["person_id"]);
      if (typeof dateOfBirth !== "string") {
        unknown.push(id);
        continue;
      }
      const householdPerson = household.get(row["profile_id"])?.["person_id"];
      const startAge =
        row[START_AGE] ??
        startAges.get(pairKey(row["profile_id"], householdPerson));
      updates.push({
        table: PERSON_ROWS,
        id,
        set: {
          [FULL_AGE_AMOUNT]: (
            benefit / shareAtStart(dateOfBirth, startAge)
          ).toFixed(2),
        },
      });
      converted++;
    }
    if (unknown.length > 0)
      throw new ConverterRefusal("noPerson", { [PERSON_ROWS]: unknown });
    return {
      updates,
      notes: [
        `${converted} Social Security benefits converted to the amount at full retirement age`,
        ...(unreadable > 0
          ? [`${unreadable} benefits that aren't a number are now not set`]
          : []),
      ],
    };
  },
} as const;
