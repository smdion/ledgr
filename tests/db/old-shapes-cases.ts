/**
 * An invented household holding every shape the old-shapes tag converts, held by the restore step and
 * the real migrator on SQLite and PostgreSQL to one list.
 */
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const TAG = "0028_v0128_old_shapes";

/** Each lump sum as stored, and what the tag adds to it. */
export const LUMP_SUMS: readonly [string, Row, Row][] = [
  [
    "v0.7's: an amount and an account type",
    { amount: 1000, targetAccount: "401k" },
    {
      taxType: "traditional",
      targetOwnerName: "",
      targetPerformanceAccountId: null,
    },
  ],
  [
    "Roth, named, with no owner",
    {
      amount: 2000,
      targetAccount: "ira",
      taxType: "roth",
      targetAccountName: "Example IRA",
      label: "Gift",
    },
    { targetOwnerName: "", targetPerformanceAccountId: null },
  ],
  [
    "an account id with no owner id (joint)",
    {
      amount: 3000,
      targetAccount: "brokerage",
      targetAccountName: "Example Brokerage",
      targetOwnerName: "Example Person",
      targetPerformanceAccountId: 205,
    },
    { taxType: "traditional", targetOwnerPersonId: null },
  ],
  [
    "whole",
    {
      amount: 4000,
      targetAccount: "401k",
      taxType: "roth",
      targetAccountName: "Example 401k",
      targetOwnerName: "Example Person",
      targetPerformanceAccountId: 201,
      targetOwnerPersonId: 701,
    },
    {},
  ],
];
/** Values no version reads: left as they are, and no key is added for one that is there. */
const UNREADABLE = [
  { amount: 5000 },
  {
    amount: 6000,
    targetAccount: "401k",
    taxType: null,
    targetOwnerName: null,
    targetPerformanceAccountId: null,
  },
];

const EVENT = {
  id: "a",
  year: "2030",
  amount: "-1000",
  targetAccount: "brokerage",
  targetAccountName: "",
  taxType: "",
  label: "Example",
};
const EVENT_ADDS = { targetOwnerName: "", targetPerformanceAccountId: null };

const limit = (id: number, year: number, type: string, value: string) => ({
  id,
  tax_year: year,
  limit_type: type,
  value,
  notes: id === 902 ? "Example note" : null,
});

/** The household before the tag, in the order its rows can be inserted; JSON as values. Its ids are
 *  far from those PostgreSQL gives a converter's new rows. */
export const BEFORE: Tables = {
  projection_overrides: [
    {
      id: 921,
      override_type: "accumulation",
      overrides: [
        { year: 2030, contributionRate: 0.1 },
        {
          year: 2031,
          lumpSums: [...LUMP_SUMS.map(([, stored]) => stored), ...UNREADABLE],
        },
      ],
    },
    {
      id: 922,
      override_type: "decumulation",
      overrides: [{ year: 2050, lumpSums: [LUMP_SUMS[0]![1]] }],
    },
    { id: 923, override_type: "brokerage", overrides: [EVENT] },
  ],
  contribution_limits: [
    limit(901, 2001, "ira_limit", "2000.000000"),
    limit(902, 2001, "example_own_limit", "1234.500000"),
    limit(903, 2002, "example_own_limit", "0.250000"),
  ],
};

/** `BEFORE` as the tag leaves it, as `shown` reads it. */
export const AFTER = {
  accumulation: [
    { year: 2030, contributionRate: 0.1 },
    {
      year: 2031,
      lumpSums: [
        ...LUMP_SUMS.map(([, stored, added]) => ({ ...stored, ...added })),
        ...UNREADABLE,
      ],
    },
  ],
  decumulation: [
    {
      year: 2050,
      lumpSums: [{ ...LUMP_SUMS[0]![1], ...LUMP_SUMS[0]![2] }],
    },
  ],
  brokerage: [{ ...EVENT, ...EVENT_ADDS }],
  limits: [901],
  kept: [
    {
      taxYear: 2001,
      limitType: "example_own_limit",
      value: 1234.5,
      notes: "Example note",
    },
    { taxYear: 2002, limitType: "example_own_limit", value: 0.25, notes: null },
  ],
};

/** Roth basis rows: contribution basis, conversion basis and notes, before and after the tag. */
export const BASIS: readonly [
  string,
  readonly [string, string, string | null],
  readonly [number, number, string | null],
][] = [
  [
    "contributions below zero",
    ["-500.00", "200.00", null],
    [
      0,
      200,
      "Ledgr changed the saved contribution basis from -500.00 to 0: a basis can't be below zero.",
    ],
  ],
  [
    "both below zero, with a note of the household's",
    ["-0.01", "-1234.50", "Example remark"],
    [
      0,
      0,
      "Example remark Ledgr changed the saved contribution basis from -0.01 to 0: a basis can't be below zero. Ledgr changed the saved conversion basis from -1234.50 to 0: a basis can't be below zero.",
    ],
  ],
  ["none below zero", ["0.00", "700.25", null], [0, 700.25, null]],
];

/** `BASIS` as a household's rows; needs `SPLIT_ROWS`'s person. */
export const BASIS_ROWS: Tables = {
  performance_accounts: [
    {
      id: 201,
      institution: "Example Bank",
      account_type: "ira",
      account_label: "Example 201",
      ownership_type: "individual",
      parent_category: "Retirement",
    },
  ],
  account_basis: BASIS.map(([, [contribution, conversion, notes]], i) => ({
    id: 951 + i,
    performance_account_id: 201,
    owner_person_id: 701,
    year: 2001 + i,
    contribution_basis: contribution,
    conversion_basis: conversion,
    notes,
  })),
};

/** The basis rows as `BASIS` gives them after. */
export const basisShown = (tables: Record<string, readonly unknown[]>) =>
  (tables["account_basis"] as Row[])
    .toSorted((a, b) => Number(a["id"]) - Number(b["id"]))
    .map((r) => [
      Number(r["contribution_basis"]),
      Number(r["conversion_basis"]),
      r["notes"],
    ]);

/** The saved splits a year's withdrawals run on, by settings row; each after the tag. */
export const SPLITS: readonly [string, unknown, unknown][] = [
  [
    "a part of the account types",
    { "401k": 0.6, ira: 0.4 },
    { "401k": 0.6, "403b": 0, ira: 0.4, hsa: 0, brokerage: 0 },
  ],
  [
    "and one this version doesn't know",
    { "401k": 0.7, future_type: 0.3 },
    {
      "401k": 0.7,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
      future_type: 0.3,
    },
  ],
  [
    "every account type",
    { "401k": 0.2, "403b": 0.2, ira: 0.2, hsa: 0.2, brokerage: 0.2 },
    { "401k": 0.2, "403b": 0.2, ira: 0.2, hsa: 0.2, brokerage: 0.2 },
  ],
  // The plan can't run on these, before or after: percents, a total far off 100%, text, and none.
  [
    "percents",
    { "401k": 60, ira: 40 },
    { "401k": 60, "403b": 0, ira: 40, hsa: 0, brokerage: 0 },
  ],
  [
    "a total far off 100%",
    { "401k": 0.1 },
    { "401k": 0.1, "403b": 0, ira: 0, hsa: 0, brokerage: 0 },
  ],
  [
    "text",
    { "401k": "0.6", ira: 0.4 },
    { "401k": "0.6", "403b": 0, ira: 0.4, hsa: 0, brokerage: 0 },
  ],
  ["none", {}, { "401k": 0, "403b": 0, ira: 0, hsa: 0, brokerage: 0 }],
  ["a list", [0.6, 0.4], [0.6, 0.4]],
  ["nothing saved", null, null],
];

/** `SPLITS` as a household's settings, one profile each, for the real migrator. */
export const SPLIT_ROWS: Tables = {
  people: [{ id: 701, name: "Example Person", date_of_birth: "1970-01-15" }],
  retirement_profiles: SPLITS.map((_, i) => ({
    id: 801 + i,
    name: `Example ${i}`,
  })),
  retirement_settings: SPLITS.map(([, withdrawal_splits], i) => ({
    id: 801 + i,
    profile_id: 801 + i,
    person_id: 701,
    return_after_retirement: "0.050000",
    annual_inflation: "0.030000",
    withdrawal_splits,
  })),
};

/** The settings' splits in `SPLITS` order. */
export const splitsShown = (tables: Record<string, readonly unknown[]>) =>
  (tables["retirement_settings"] as Row[])
    .toSorted((a, b) => Number(a["id"]) - Number(b["id"]))
    .map((r) => parsed(r["withdrawal_splits"]));

const parsed = (v: unknown): unknown =>
  typeof v === "string" ? JSON.parse(v) : v;

/** The household's rows as AFTER reads them. */
export function shown(tables: Record<string, readonly unknown[]>) {
  const rows = (table: string) => (tables[table] ?? []) as Row[];
  const set = (type: string) =>
    parsed(
      rows("projection_overrides").find((r) => r["override_type"] === type)?.[
        "overrides"
      ],
    );
  const kept = rows("app_settings").find(
    (r) => r["key"] === "contribution_limits_before_bridge",
  );
  return {
    accumulation: set("accumulation"),
    decumulation: set("decumulation"),
    brokerage: set("brokerage"),
    limits: rows("contribution_limits").map((r) => Number(r["id"])),
    kept: kept
      ? (parsed(kept["value"]) as Row[]).map((r) => ({
          ...r,
          value: Number(r["value"]),
        }))
      : [],
  };
}

/** `BEFORE` with each JSON column as text, as SQLite holds it. */
export const asText = (): Tables => ({
  ...structuredClone(BEFORE),
  projection_overrides: BEFORE["projection_overrides"]!.map((r) => ({
    ...r,
    overrides: JSON.stringify(r["overrides"]),
  })),
});
