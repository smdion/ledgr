/** Invented rows for the retirement person-values tag: each person in a
 *  profile with a settings row gets a per-person row; an empty start age
 *  there takes the household row's, and an empty Social Security amount the
 *  person's own settings row's in that profile (never another person's). */

export const TAG = "0037_v0113_retirement_person_values";

/** Person 82 is the primary; 81 has the lowest id. */
export const PEOPLE = [
  { id: 81, name: "Invented Saver", primary: false },
  { id: 82, name: "Invented Planner", primary: true },
  { id: 83, name: "Invented Partner", primary: false },
  // No row in any profile: gets one in each profile with a settings row.
  { id: 84, name: "Invented Newcomer", primary: false },
] as const;

export const PROFILES = [
  { id: 51, name: "Invented Profile A" },
  { id: 52, name: "Invented Profile B" },
] as const;

/** Settings rows with their copies of the person's values. */
export const SETTINGS = [
  // Profile A: the primary's row (902) is the household row.
  {
    id: 901,
    profileId: 51,
    personId: 81,
    age: 62,
    end: 92,
    ss: "1800",
    start: 68,
  },
  {
    id: 902,
    profileId: 51,
    personId: 82,
    age: 65,
    end: 95,
    ss: "2500",
    start: 67,
  },
  // Profile B: no primary row, so the lowest person id's.
  {
    id: 903,
    profileId: 52,
    personId: 81,
    age: 60,
    end: 90,
    ss: "2000",
    start: 66,
  },
  // No profile: no per-person row can hold its values.
  {
    id: 904,
    profileId: null,
    personId: 84,
    age: 61,
    end: 91,
    ss: "900",
    start: 63,
  },
] as const;

export type PersonRowCase = {
  readonly id: number;
  readonly profileId: number;
  readonly personId: number;
  readonly before: { ss: string | null; start: number | null };
  readonly after: { ss: string | null; start: number | null };
};

export const PERSON_ROWS: readonly PersonRowCase[] = [
  // Both empty: the own settings row's amount, the household row's start age.
  {
    id: 1001,
    profileId: 51,
    personId: 81,
    before: { ss: null, start: null },
    after: { ss: "1800", start: 67 },
  },
  // Both set: kept, whatever the settings rows hold.
  {
    id: 1002,
    profileId: 51,
    personId: 82,
    before: { ss: "2600", start: 70 },
    after: { ss: "2600", start: 70 },
  },
  // No own settings row: the amount stays missing, never the household's.
  {
    id: 1003,
    profileId: 51,
    personId: 83,
    before: { ss: null, start: null },
    after: { ss: null, start: 67 },
  },
  // Own row in another profile only: the amount stays missing.
  {
    id: 1004,
    profileId: 52,
    personId: 82,
    before: { ss: null, start: 69 },
    after: { ss: null, start: 69 },
  },
  // The household person: their own row is the household row.
  {
    id: 1005,
    profileId: 52,
    personId: 81,
    before: { ss: null, start: null },
    after: { ss: "2000", start: 66 },
  },
];

/** The per-person rows the converter updates. */
export const WRITTEN = [1001, 1003, 1005];

/** The rows it adds: the household row's ages and start age (what the
 *  engine read), and no amount (none of them has an own settings row in
 *  the profile). */
export const ADDED = [
  { profileId: 51, personId: 84, age: 65, end: 95, ss: null, start: 67 },
  { profileId: 52, personId: 83, age: 60, end: 90, ss: null, start: 66 },
  { profileId: 52, personId: 84, age: 60, end: 90, ss: null, start: 66 },
] as const;

export const NOTES = [
  "3 per-person retirement rows added, 3 Social Security start ages and 2 amounts filled from the settings rows",
  "1 settings rows with no profile lose their ages and Social Security",
];
