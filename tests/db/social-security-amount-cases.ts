/**
 * Invented rows for the one-Social-Security-amount tag, held by the restore step and the real
 * migrator on SQLite and PostgreSQL to one list. Each `after` is worked by hand from the law
 * (42 USC 402(q) and (w); 20 CFR 404.410, 404.313): the Benefit divided by the share paid at the
 * start age, to the cent.
 */
export const TAG = "0012_v0122_one_social_security_amount";

/** Full retirement ages: Alex 67, Sam 66 and 6 months, Pat 66 and 10 months (a January 1 birth
 *  counts as the year before, 20 CFR 404.102). */
export const PEOPLE = [
  { id: 1, name: "Alex", date_of_birth: "1980-06-15", is_primary_user: true },
  { id: 2, name: "Sam", date_of_birth: "1957-03-10", is_primary_user: false },
  { id: 3, name: "Pat", date_of_birth: "1960-01-01", is_primary_user: false },
] as const;

export const PROFILES = [1, 2, 3, 4].map((id) => ({
  id,
  name: `Example ${id}`,
}));

/** Alex's row is each profile's household row, so theirs is the start age a blank one reads. */
export const SETTINGS = PROFILES.map(({ id }) => ({
  id,
  profile_id: id,
  person_id: 1,
  return_after_retirement: "0.050000",
  annual_inflation: "0.030000",
}));

type Case = {
  readonly id: number;
  readonly profile: number;
  readonly person: number;
  /** What was stored: the Benefit, the full-age amount, the start age. */
  readonly benefit: string | null;
  readonly pia: string | null;
  readonly start: number | null;
  /** The one amount after the tag. */
  readonly after: string | null;
  /** What the plan paid a month at the start age before the tag; null where it paid none. */
  readonly paid: number | null;
  /** The share of the full-age amount the law pays at the start age the plan reads. */
  readonly share: number;
};

export const CASES: readonly Case[] = [
  // 60 months early: 1 − 36 × 5/9% − 24 × 5/12% = 0.70.
  {
    id: 11,
    profile: 1,
    person: 1,
    benefit: "3000.00",
    pia: null,
    start: 62,
    after: "4285.71",
    paid: 3000,
    share: 0.7,
  },
  // No start age: Alex's 62, 54 months early: 1 − 20% − 18 × 5/12% = 0.725.
  {
    id: 12,
    profile: 1,
    person: 2,
    benefit: "1200.00",
    pia: null,
    start: null,
    after: "1655.17",
    paid: 1200,
    share: 0.725,
  },
  // 2 months late at 2/3% each.
  {
    id: 13,
    profile: 1,
    person: 3,
    benefit: "2000.00",
    pia: null,
    start: 67,
    after: "1973.68",
    paid: 2000,
    share: 1 + 2 * (2 / 300),
  },
  // Both stored: the full-age amount already won.
  {
    id: 21,
    profile: 2,
    person: 1,
    benefit: "2600.00",
    pia: "2000.00",
    start: 70,
    after: "2000.00",
    paid: 2480,
    share: 1.24,
  },
  // Neither: still not set.
  {
    id: 22,
    profile: 2,
    person: 2,
    benefit: null,
    pia: null,
    start: 67,
    after: null,
    paid: null,
    share: 1.04,
  },
  // A typed $0 stays $0.
  {
    id: 23,
    profile: 2,
    person: 3,
    benefit: "0.00",
    pia: null,
    start: 62,
    after: "0.00",
    paid: 0,
    share: 0.7083,
  },
  // A full-age amount of $0 read as not set, so the Benefit decides.
  {
    id: 31,
    profile: 3,
    person: 1,
    benefit: "1500.00",
    pia: "0.00",
    start: 70,
    after: "1209.68",
    paid: 1500,
    share: 1.24,
  },
  // The same with no Benefit: not set.
  {
    id: 32,
    profile: 3,
    person: 2,
    benefit: null,
    pia: "0.00",
    start: 67,
    after: null,
    paid: null,
    share: 1.04,
  },
  // No start age: Alex's 70, 38 months late.
  {
    id: 33,
    profile: 3,
    person: 3,
    benefit: "2100.00",
    pia: null,
    start: null,
    after: "1675.53",
    paid: 2100,
    share: 1 + 38 * (2 / 300),
  },
  // No start age on either row: the first whole age at or after full retirement age.
  {
    id: 41,
    profile: 4,
    person: 1,
    benefit: "2500.00",
    pia: null,
    start: null,
    after: "2500.00",
    paid: 2500,
    share: 1,
  },
  {
    id: 42,
    profile: 4,
    person: 2,
    benefit: "2500.00",
    pia: null,
    start: null,
    after: "2403.85",
    paid: 2500,
    share: 1.04,
  },
];

/** The rows as stored before the tag. */
export const PERSON_ROWS = CASES.map((c) => ({
  id: c.id,
  profile_id: c.profile,
  person_id: c.person,
  retirement_age: 65,
  end_age: 95,
  social_security_monthly: c.benefit,
  social_security_pia: c.pia,
  ss_start_age: c.start,
}));

/** Each row's amount and start age after the tag, numbers compared as numbers. */
export const AFTER = CASES.map((c) => ({
  id: c.id,
  pia: c.after === null ? null : Number(c.after),
  start: c.start,
}));

/** The same rows once every later tag has run: tag 0013 makes a stored $0 "not entered". */
export const AFTER_ALL = AFTER.map((r) =>
  r.pia === 0 ? { ...r, pia: null } : r,
);

/** Stored rows as AFTER reads them. */
export const amounts = (rows: readonly Record<string, unknown>[]) =>
  rows
    .map((r) => ({
      id: Number(r["id"]),
      pia:
        r["social_security_pia"] == null
          ? null
          : Number(r["social_security_pia"]),
      start: r["ss_start_age"] ?? null,
    }))
    .toSorted((a, b) => a.id - b.id);
