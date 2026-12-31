/**
 * An invented household for the Performance history tag, held by the restore step and the real
 * migrator on SQLite and PostgreSQL to one list. The history rows are worked out by hand.
 */
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const TAG = "0021_v0128_performance_history";

const PERSON = 801;

const account = (id: number, type: string, category: string) => ({
  id,
  institution: "Example Bank",
  account_type: type,
  account_label: `Example ${id}`,
  ownership_type: "individual",
  owner_person_id: PERSON,
  parent_category: category,
});

/** A year's figures: money at the start, put in, gained and at the end. */
type Money = readonly [number, number, number, number];
const money = ([beginning, contributions, gain, ending]: Money) => ({
  beginning_balance: beginning.toFixed(2),
  total_contributions: contributions.toFixed(2),
  yearly_gain_loss: gain.toFixed(2),
  ending_balance: ending.toFixed(2),
});

const record = (
  id: number,
  year: number,
  accountId: number,
  category: string,
  figures: Money,
) => ({
  id,
  year,
  institution: "Example Bank",
  account_label: `Example ${accountId}`,
  ...money(figures),
  parent_category: category,
  performance_account_id: accountId,
});

/** A stored total. `lifetime` is gains, contributions and match. */
const total = (
  id: number,
  year: number,
  category: string,
  figures: Money,
  lifetime: readonly [number, number, number],
  more: Row,
) => ({
  id,
  year,
  category,
  ...money(figures),
  lifetime_gains: lifetime[0].toFixed(2),
  lifetime_contributions: lifetime[1].toFixed(2),
  lifetime_match: lifetime[2].toFixed(2),
  ...more,
});

const CLOSED = { is_finalized: true };
const OPEN = { is_finalized: false };

/**
 * The household before the tag, in the order its rows can be inserted. 2001 has no accounts' records.
 * In 2002 the 401(k)'s employer money is only on its category, and Brokerage's ending was typed $10
 * over its account's. 2003 is open, with old figures on its totals, and holds the $0 row of an HSA
 * whose type was changed.
 */
export const BEFORE: Tables = {
  people: [{ id: PERSON, name: "Example Person", date_of_birth: "1970-01-15" }],
  performance_accounts: [
    account(811, "401k", "Retirement"),
    account(812, "brokerage", "Retirement"),
    account(813, "brokerage", "Portfolio"),
  ],
  account_performance: [
    record(821, 2002, 811, "Retirement", [1150, 100, 60, 1310]),
    record(822, 2002, 812, "Retirement", [220, 0, 10, 230]),
    record(823, 2003, 811, "Retirement", [1310, 50, 40, 1400]),
    record(824, 2003, 812, "Retirement", [230, 0, 5, 235]),
    record(825, 2003, 813, "Portfolio", [0, 500, 0, 500]),
  ],
  annual_performance: [
    // Typed: 6% where the figures give 4.76%, and $200, $800 and $40 from before 2001.
    total(831, 2001, "401k/IRA", [1000, 100, 50, 1150], [250, 900, 40], {
      ...CLOSED,
      annual_return_pct: "0.060000",
    }),
    total(832, 2001, "Brokerage", [200, 0, 20, 220], [20, 0, 0], CLOSED),
    total(
      833,
      2001,
      "Portfolio",
      [1200, 100, 70, 1370],
      [270, 900, 40],
      CLOSED,
    ),
    total(834, 2002, "401k/IRA", [1150, 100, 60, 1310], [310, 1000, 70], {
      ...CLOSED,
      annual_return_pct: "0.050000",
      employer_contributions: "30.00",
    }),
    total(835, 2002, "Brokerage", [220, 0, 10, 240], [30, 0, 0], {
      ...CLOSED,
      annual_return_pct: "0.045455",
    }),
    total(836, 2002, "Portfolio", [1370, 100, 70, 1550], [340, 1000, 70], {
      ...CLOSED,
      annual_return_pct: "0.049296",
      employer_contributions: "30.00",
    }),
    total(837, 2003, "401k/IRA", [1310, 0, 0, 1310], [310, 1000, 70], OPEN),
    total(838, 2003, "HSA", [0, 0, 0, 0], [0, 0, 0], OPEN),
    total(839, 2003, "Portfolio", [1550, 0, 0, 1550], [340, 1000, 70], OPEN),
  ],
};

/** Beginning, put in, gain, ending, employer; the typed return; lifetime brought in. */
type Shown = readonly [
  string,
  readonly number[],
  number | null,
  readonly number[],
];

/** The history rows after the tag. */
export const AFTER: readonly Shown[] = [
  ["2001 401k/IRA", [1000, 100, 50, 1150, 0], 0.06, [200, 800, 40]],
  ["2001 Brokerage", [200, 0, 20, 220, 0], null, [0, 0, 0]],
  ["2002 401k/IRA", [0, 0, 0, 0, 30], null, [0, 0, 0]],
  ["2002 Brokerage", [0, 0, 0, 10, 0], null, [0, 0, 0]],
];

/** The columns a total and its kept copy share, as numbers: PostgreSQL and SQLite word them apart. */
const COLUMNS = [
  "beginning_balance",
  "total_contributions",
  "yearly_gain_loss",
  "ending_balance",
  "employer_contributions",
  "distributions",
  "fees",
  "rollovers",
  "lifetime_gains",
  "lifetime_contributions",
  "lifetime_match",
];
const numbers = (row: Row, columns: readonly string[]) =>
  columns.map((c) => Number(row[c] ?? 0));
const returnOf = (row: Row) =>
  row["annual_return_pct"] == null ? null : Number(row["annual_return_pct"]);
const name = (row: Row) => `${String(row["year"])} ${String(row["category"])}`;
const byName = <T extends readonly [string, ...unknown[]]>(rows: T[]) =>
  rows.sort(([a], [b]) => (a < b ? -1 : 1));

export const historyShown = (tables: Record<string, readonly unknown[]>) =>
  byName(
    (tables["performance_history"] as Row[]).map((r): Shown => [
      name(r),
      numbers(r, COLUMNS.slice(0, 5)),
      returnOf(r),
      numbers(r, COLUMNS.slice(8)),
    ]),
  );

/** Totals as either table holds them. */
export const totalsShown = (rows: readonly unknown[] | undefined) =>
  byName(
    ((rows ?? []) as Row[]).map(
      (r) =>
        [
          name(r),
          numbers(r, COLUMNS),
          returnOf(r),
          Boolean(r["is_finalized"]),
        ] as const,
    ),
  );

/** The household with a stored total that isn't a number: nothing can give that total again. */
export const NOT_A_NUMBER: Tables = {
  ...BEFORE,
  annual_performance: BEFORE["annual_performance"]!.map((r) =>
    r["id"] === 832 ? { ...r, ending_balance: "NaN" } : r,
  ),
};
export const REFUSED = /\(rows: annual_performance 831, 832, 833\)/;
