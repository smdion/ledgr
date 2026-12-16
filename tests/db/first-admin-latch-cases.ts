/** Invented installs for the first-admin latch tag: each holds a person or
 *  none, and an `onboarding_completed` row or none, stored as JSON text (as
 *  SQLite holds it; PostgreSQL's jsonb takes the same text). The tag sets
 *  the flag to true only where a person exists and the flag isn't a boolean;
 *  a set flag stays as it is. */

export const TAG = "0036_v0113_first_admin_latch";

export type LatchCase = {
  readonly name: string;
  readonly person: boolean;
  /** The stored value's JSON text, or null for no row. */
  readonly before: string | null;
  /** The value's JSON text after the tag, or null for no row. */
  readonly after: string | null;
};

export const CASES: readonly LatchCase[] = [
  { name: "a person and no flag", person: true, before: null, after: "true" },
  {
    name: "a person and a flag that isn't a boolean",
    person: true,
    before: '"yes"',
    after: "true",
  },
  {
    name: "a person and the flag false (the gate open on purpose)",
    person: true,
    before: "false",
    after: "false",
  },
  {
    name: "a person and the flag true",
    person: true,
    before: "true",
    after: "true",
  },
  { name: "no person and no flag", person: false, before: null, after: null },
  {
    name: "no person and the flag false",
    person: false,
    before: "false",
    after: "false",
  },
];

/** The case an upgrade closes for good: a person and no flag. */
export const UNSET = CASES[0]!;
