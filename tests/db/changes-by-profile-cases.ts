/**
 * An invented household for the Changes by year tag, held by the restore step and the real migrator
 * on SQLite and PostgreSQL to one list.
 */
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const TAG = "0025_v0128_changes_by_profile";

const ALEX = 801;
const SAM = 802;
const PROFILES = [811, 812];

/** Whole, so the old-shapes tag adds nothing to it. */
const LUMP_SUM = {
  amount: 5000,
  targetAccount: "ira",
  taxType: "traditional",
  targetOwnerName: "",
  targetPerformanceAccountId: null,
};
const EARLY = [
  { year: 2030, contributionRate: 0.1 },
  { year: 2031, lumpSums: [LUMP_SUM] },
];
const LATER = [{ year: 2050, withdrawalOrder: ["401k", "ira"] }];
const EVENTS = [{ id: "e1", year: "2032", amount: "-900" }];

const set = (id: number, type: string, overrides: object[]) => ({
  id,
  override_type: type,
  overrides: JSON.stringify(overrides),
  created_by: "Example Person",
});

/** The household before the tag, in the order its rows can be inserted. */
export const BEFORE: Tables = {
  people: [
    { id: ALEX, name: "Example Person", date_of_birth: "1980-01-15" },
    { id: SAM, name: "Example Partner", date_of_birth: "1982-03-15" },
  ],
  contribution_profiles: [
    { id: 821, name: "Example Later", contribution_active_fields: "{}" },
  ],
  retirement_profiles: PROFILES.map((id) => ({ id, name: `Example ${id}` })),
  retirement_salary_overrides: [
    {
      id: 831,
      person_id: ALEX,
      projection_year: 2030,
      override_salary: "90000.00",
      contribution_profile_id: 821,
      notes: "Example note",
      created_by: "Example Person",
    },
    {
      id: 832,
      person_id: SAM,
      projection_year: 2030,
      override_salary: "50000.00",
      contribution_profile_id: null,
      notes: null,
      created_by: "Example Person",
    },
  ],
  projection_overrides: [
    set(841, "accumulation", EARLY),
    set(842, "decumulation", LATER),
    set(843, "brokerage", EVENTS),
  ],
};

/** Every change after the tag, by the Retirement Profile it belongs to (null: the household's). */
export const AFTER = {
  retirement_salary_overrides: PROFILES.flatMap((profile) => [
    [profile, ALEX, 2030, 90000, 821, "Example note", "Example Person"],
    [profile, SAM, 2030, 50000, null, null, "Example Person"],
  ]),
  projection_overrides: [
    [null, "brokerage", EVENTS, "Example Person"],
    ...PROFILES.flatMap((profile) => [
      [profile, "accumulation", EARLY, "Example Person"],
      [profile, "decumulation", LATER, "Example Person"],
    ]),
  ],
};

const asJson = (cell: unknown): unknown =>
  typeof cell === "string" ? JSON.parse(cell) : cell;
const idOf = (cell: unknown) => (cell == null ? null : Number(cell));
/** By every cell, so neither database's row order counts. */
const inOrder = (rows: unknown[][]) =>
  rows.toSorted((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b), "en"),
  );

/** Stored rows as AFTER reads them. */
export const shown = (tables: Record<string, readonly unknown[]>) => ({
  retirement_salary_overrides: inOrder(
    (tables["retirement_salary_overrides"] as Row[]).map((r) => [
      idOf(r["profile_id"]),
      Number(r["person_id"]),
      Number(r["projection_year"]),
      Number(r["override_salary"]),
      idOf(r["contribution_profile_id"]),
      r["notes"] ?? null,
      r["created_by"],
    ]),
  ),
  projection_overrides: inOrder(
    (tables["projection_overrides"] as Row[]).map((r) => [
      idOf(r["profile_id"]),
      r["override_type"],
      asJson(r["overrides"]),
      r["created_by"],
    ]),
  ),
});
export const AFTER_IN_ORDER = {
  retirement_salary_overrides: inOrder(AFTER.retirement_salary_overrides),
  projection_overrides: inOrder(AFTER.projection_overrides),
};
