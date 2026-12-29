/**
 * Invented Performance rows for the figures-through tag, held by the restore step and the real
 * migrator on SQLite and PostgreSQL to one list. The one stamp for all accounts says October 5,
 * 2026, 11 p.m. in the household's zone, already October 6 in UTC.
 */
export const TAG = "0013_v0124_figures_through";

export const STAMP = "2026-10-06T03:00:00.000Z";

type Case = {
  readonly id: number;
  readonly year: number;
  /** Contributions with the employer's, and the employer's. */
  readonly money: readonly [total: string, employer: string];
  /** Another figure that holds $600.00. */
  readonly flow?: "distributions" | "rollovers" | "fees";
  readonly closed?: true;
  /** What the SimpleFIN fills kept for the row. */
  readonly firstFill?: string;
  readonly estimated?: string;
  /** Its day after the tag; null for a row with nothing recorded. */
  readonly day: string | null;
};

export const CASES: readonly Case[] = [
  // Typed by hand: the stamp's day.
  { id: 101, year: 2026, money: ["3000.00", "0.00"], day: "2026-10-05" },
  // Nothing recorded.
  { id: 102, year: 2026, money: ["0.00", "0.00"], day: null },
  // Filled from a feed: the day its first fill counted from.
  {
    id: 103,
    year: 2026,
    money: ["3900.00", "300.00"],
    firstFill: "2026-08-31",
    day: "2026-08-31",
  },
  // Filled from an estimate since: the last day that covered.
  {
    id: 104,
    year: 2026,
    money: ["3400.00", "0.00"],
    firstFill: "2026-06-30",
    estimated: "2026-09-15",
    day: "2026-09-15",
  },
  // Employer money alone is money.
  { id: 105, year: 2026, money: ["500.00", "500.00"], day: "2026-10-05" },
  // Last year, still open: inside its own year.
  { id: 106, year: 2025, money: ["5000.00", "0.00"], day: "2025-12-31" },
  // Money out, moved or taken as fees says nothing of what was put in: last year's end.
  ...(["distributions", "rollovers", "fees"] as const).map((flow, i) => ({
    id: 109 + i,
    year: 2026,
    money: ["0.00", "0.00"] as const,
    flow,
    day: "2025-12-31",
  })),
  // A fill that found nothing yet still says where the next one starts.
  {
    id: 112,
    year: 2026,
    money: ["0.00", "0.00"],
    firstFill: "2026-08-31",
    day: "2026-08-31",
  },
  // Closed years run to their end, with or without money.
  {
    id: 107,
    year: 2024,
    money: ["4000.00", "0.00"],
    closed: true,
    day: "2024-12-31",
  },
  {
    id: 108,
    year: 2024,
    money: ["0.00", "0.00"],
    closed: true,
    day: "2024-12-31",
  },
];

/** The account they are kept for. */
export const ACCOUNT = {
  id: 90,
  institution: "Example Bank",
  account_type: "401k",
  account_label: "Example 401(k)",
  ownership_type: "individual",
  parent_category: "Retirement",
};

const ledgerMap = (field: "firstFill" | "estimated") =>
  Object.fromEntries(
    CASES.flatMap((c) => (c[field] ? [[c.id, c[field]]] : [])),
  );

/** The settings the days are read from, by key. */
export const SETTINGS = {
  household_timezone: "America/New_York",
  performance_last_updated: STAMP,
  simplefin_fill_ledger: {
    performance: {
      2026: {
        baselines: ledgerMap("firstFill"),
        counted: {},
        estimatedThrough: ledgerMap("estimated"),
      },
    },
  },
};

/** The rows as stored before the tag. */
export const RECORDS = CASES.map((c) => ({
  id: c.id,
  year: c.year,
  institution: "Example Bank",
  account_label: `Example ${c.id}`,
  beginning_balance: "0.00",
  total_contributions: c.money[0],
  employer_contributions: c.money[1],
  distributions: c.flow === "distributions" ? "600.00" : "0.00",
  rollovers: c.flow === "rollovers" ? "600.00" : "0.00",
  fees: c.flow === "fees" ? "600.00" : "0.00",
  yearly_gain_loss: "0.00",
  ending_balance: c.money[0],
  parent_category: "Retirement",
  is_finalized: c.closed === true,
  performance_account_id: ACCOUNT.id,
}));

export const AFTER = CASES.map(({ id, day }) => ({ id, day })).toSorted(
  (a, b) => a.id - b.id,
);

/** Stored rows as AFTER reads them. */
export const days = (rows: readonly Record<string, unknown>[]) =>
  rows
    .map((r) => ({ id: Number(r["id"]), day: r["figures_through"] ?? null }))
    .toSorted((a, b) => a.id - b.id);
