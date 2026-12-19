/**
 * Invented installs for the filing-status tag's tests: people, their jobs, the W-4 box on each
 * job's Salary Profile entry, the active Retirement Profile's own status and the saved settings.
 * Each case names what the tag leaves in app_settings. Invented names and amounts only.
 */
import { complete } from "./salary-entries-cases";

export {
  FILING_STATUS_TAG as TAG,
  FILING_STATUS_UPGRADE_KEY as MARKER_KEY,
} from "@/lib/db/migrate/v0113-filing-status";

/** Mid-year, so no zone moves its year. */
export const UPGRADE_DAY = new Date("2027-06-15T12:00:00Z");

export type Install = {
  /** Person ids; `primary` marks one. */
  people: { id: number; primary?: boolean }[];
  /** `end` absent = a current job; `box` absent = no entry for the job in
   *  the active Salary Profile (a complete entry always has a box). */
  jobs: {
    id: number;
    person: number;
    end?: string;
    speculative?: boolean;
    box?: "MFJ" | "Single" | "HOH";
    /** An entry the entry schema refuses (a salary below zero). */
    unreadable?: true;
  }[];
  /** The active Retirement Profile's own status; absent = Auto. */
  profileStatus?: string;
  /** Settings saved before the tag, as values. */
  saved?: Record<string, unknown>;
};

/** The settings the tag adds, as values: the status, and the marker. */
export type Added = { status?: string; marker?: "fromW4" | "settled" };

const ALEX = { id: 1, primary: true };
const SAM = { id: 2 };

export const CASES: { name: string; install: Install; added: Added }[] = [
  {
    name: "no status saved: the primary person's W-4 box, to confirm",
    install: { people: [ALEX, SAM], jobs: [{ id: 1, person: 1, box: "MFJ" }] },
    added: { status: "MFJ", marker: "fromW4" },
  },
  {
    name: "a saved status stays; nothing to confirm",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, box: "Single" }],
      saved: { tax_filing_status: "HOH" },
    },
    added: { marker: "settled" },
  },
  {
    // Its figures then read none saved: the profile's status, else Single and the ask.
    name: "a saved status this version can't read stays as stored",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, box: "MFJ" }],
      saved: { tax_filing_status: "MFS" },
    },
    added: { marker: "settled" },
  },
  {
    name: "no job held this year: no W-4, nothing filled",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, end: "2026-12-31", box: "MFJ" }],
    },
    added: { marker: "settled" },
  },
  {
    name: "a job that ended this year still counts",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, end: "2027-03-31", box: "HOH" }],
    },
    added: { status: "HOH", marker: "fromW4" },
  },
  {
    name: "the active Retirement Profile has its own status: nothing filled",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, box: "MFJ" }],
      profileStatus: "Single",
    },
    added: { marker: "settled" },
  },
  {
    name: "a QSS profile beside the W-4's MFJ box: nothing filled",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, box: "MFJ" }],
      profileStatus: "QSS",
    },
    added: { marker: "settled" },
  },
  {
    name: "the profile's own status equals the W-4's: nothing filled",
    install: {
      people: [ALEX, SAM],
      jobs: [{ id: 1, person: 1, box: "MFJ" }],
      profileStatus: "MFJ",
    },
    added: { marker: "settled" },
  },
  {
    name: "a profile status this version can't read is Auto: filled",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, box: "Single" }],
      profileStatus: "MFS",
    },
    added: { status: "Single", marker: "fromW4" },
  },
  {
    name: "the primary person first, though the other's job has the lower id",
    install: {
      people: [SAM, { id: 3, primary: true }],
      jobs: [
        { id: 1, person: 2, box: "MFJ" },
        { id: 2, person: 3, box: "Single" },
      ],
    },
    added: { status: "Single", marker: "fromW4" },
  },
  {
    name: "the primary person's job has no entry: the next person's",
    install: {
      people: [ALEX, SAM],
      jobs: [
        { id: 1, person: 1 },
        { id: 2, person: 2, box: "HOH" },
      ],
    },
    added: { status: "HOH", marker: "fromW4" },
  },
  {
    name: "a current job before one that ended this year",
    install: {
      people: [ALEX],
      jobs: [
        { id: 1, person: 1, end: "2027-02-28", box: "Single" },
        { id: 2, person: 1, box: "MFJ" },
      ],
    },
    added: { status: "MFJ", marker: "fromW4" },
  },
  {
    name: "two current jobs: the lower id's",
    install: {
      people: [ALEX],
      jobs: [
        { id: 2, person: 1, box: "MFJ" },
        { id: 1, person: 1, box: "Single" },
      ],
    },
    added: { status: "Single", marker: "fromW4" },
  },
  {
    name: "an entry the entry schema refuses reads as none: the next person's",
    install: {
      people: [ALEX, SAM],
      jobs: [
        { id: 1, person: 1, box: "MFJ", unreadable: true },
        { id: 2, person: 2, box: "Single" },
      ],
    },
    added: { status: "Single", marker: "fromW4" },
  },
  {
    name: "a speculative job's box is never read",
    install: {
      people: [ALEX],
      jobs: [{ id: 1, person: 1, speculative: true, box: "MFJ" }],
    },
    added: { marker: "settled" },
  },
  {
    name: "no person: nothing filled",
    install: { people: [], jobs: [] },
    added: { marker: "settled" },
  },
];

/** The "settled" marker a PostgreSQL-source restore adds after one setting row. */
export const SETTLED_MARKER = {
  id: 2,
  key: "tax_filing_status_upgrade",
  value: "settled",
};

/** A restore's expected tables once the tag ran on an install it fills
 *  nothing for: the "settled" marker, at app_settings' next id. */
export function withSettledMarker<T extends Record<string, unknown[]>>(
  tables: T,
): T {
  const settings = (tables["app_settings"] ?? []) as { id?: unknown }[];
  const next = Math.max(0, ...settings.map((s) => Number(s.id ?? 0))) + 1;
  return {
    ...tables,
    app_settings: [
      ...settings,
      { key: "tax_filing_status_upgrade", value: '"settled"', id: next },
    ],
  };
}

/** The active Salary Profile (id 1) holds each job's box; profile 2,
 *  not active, says HOH for every job. */
const salaryProfiles = (install: Install) => [
  {
    id: 1,
    name: "Invented active",
    salaries: Object.fromEntries(
      install.jobs.flatMap((j) =>
        j.box
          ? [
              [
                String(j.id),
                complete({
                  w4FilingStatus: j.box,
                  ...(j.unreadable ? { salary: -1 } : {}),
                }),
              ],
            ]
          : [],
      ),
    ),
  },
  {
    id: 2,
    name: "Invented other",
    salaries: Object.fromEntries(
      install.jobs.map((j) => [
        String(j.id),
        complete({ w4FilingStatus: "HOH" }),
      ]),
    ),
  },
];

/** The install's rows as a converter reads them: JSON columns as values,
 *  or (`text`) as SQLite holds them, JSON text. Ids start past 900 for
 *  settings, so a database's own rows can sit beside them. */
export function installTables(
  install: Install,
  text = false,
): Record<string, Record<string, unknown>[]> {
  const json = (v: unknown) => (text ? JSON.stringify(v) : v);
  const saved = {
    active_salary_profile_id: 1,
    active_retirement_profile_id: 1,
    ...install.saved,
  };
  return {
    people: install.people.map((p) => ({
      id: p.id,
      name: `Invented ${p.id}`,
      date_of_birth: "1980-01-01",
      is_primary_user: p.primary === true,
    })),
    jobs: install.jobs.map((j) => ({
      id: j.id,
      person_id: j.person,
      employer_name: `Invented employer ${j.id}`,
      start_date: "2020-01-01",
      end_date: j.end ?? null,
      is_speculative: j.speculative === true,
    })),
    salary_profiles: salaryProfiles(install).map((p) => ({
      ...p,
      salaries: json(p.salaries),
    })),
    retirement_profiles: [{ id: 1, name: "Invented plan" }],
    retirement_settings: install.people.map((p, i) => ({
      id: i + 1,
      person_id: p.id,
      profile_id: 1,
      filing_status: install.profileStatus ?? null,
    })),
    app_settings: Object.entries(saved).map(([key, value], i) => ({
      id: 901 + i,
      key,
      value: text || typeof value === "string" ? JSON.stringify(value) : value,
    })),
  };
}
