/**
 * An invented household for the brokerage-only Portfolio money tag, held by the restore step and the
 * real migrator on SQLite and PostgreSQL to one list.
 */
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const TAG = "0020_v0126_portfolio_brokerage_only";

const PERSON = 701;
const JOB = 711;

const account = (id: number, type: string, category: string) => ({
  id,
  institution: "Example Bank",
  account_type: type,
  account_label: `Example ${id}`,
  ownership_type: "individual",
  owner_person_id: PERSON,
  parent_category: category,
});
const contribution = (
  id: number,
  type: string,
  category: string,
  accountId: number | null,
  match = "none",
) => ({
  id,
  person_id: PERSON,
  job_id: JOB,
  account_type: type,
  parent_category: category,
  tax_treatment: type === "brokerage" ? "after_tax" : "pre_tax",
  employer_match_type: match,
  performance_account_id: accountId,
});
const holding = (
  id: number,
  type: string,
  category: string,
  accountId: number | null,
) => ({
  id,
  snapshot_id: 721,
  institution: "Example Bank",
  account_type: type,
  tax_type: type === "brokerage" ? "afterTax" : "preTax",
  amount: "1000.00",
  parent_category: category,
  performance_account_id: accountId,
});
const year = (id: number, accountId: number) => ({
  id,
  year: 2001,
  institution: "Example Bank",
  account_label: `Example ${accountId}`,
  beginning_balance: "1000.00",
  total_contributions: "0.00",
  yearly_gain_loss: "0.00",
  ending_balance: "1000.00",
  parent_category: "Portfolio",
  performance_account_id: accountId,
});
const closedYear = (id: number, date: string, split: object) => ({
  id,
  year_end_date: date,
  portfolio_by_tax_location: JSON.stringify(split),
});

/** The household before the tag, in the order its rows can be inserted. */
export const BEFORE: Tables = {
  people: [{ id: PERSON, name: "Example Person", date_of_birth: "1970-01-15" }],
  jobs: [
    {
      id: JOB,
      person_id: PERSON,
      employer_name: "Example Works",
      start_date: "2000-01-01",
    },
  ],
  performance_accounts: [
    account(201, "401k", "Portfolio"),
    account(202, "403b", "Portfolio"),
    account(203, "ira", "Portfolio"),
    account(204, "hsa", "Portfolio"),
    account(205, "brokerage", "Portfolio"),
    account(206, "brokerage", "Retirement"),
    account(207, "ira", "Retirement"),
  ],
  contribution_accounts: [
    contribution(301, "401k", "Portfolio", 201, "percent_of_contribution"),
    contribution(302, "ira", "Portfolio", null),
    contribution(303, "brokerage", "Portfolio", 205),
    // The same job's other 401(k) line, with no match of its own.
    contribution(304, "401k", "Retirement", null),
  ],
  portfolio_snapshots: [{ id: 721, snapshot_date: "2001-12-31" }],
  portfolio_accounts: [
    holding(401, "401k", "Portfolio", 201),
    holding(402, "ira", "Portfolio", null),
    holding(403, "brokerage", "Portfolio", 205),
  ],
  account_performance: [year(501, 203), year(502, 205)],
  net_worth_annual: [
    closedYear(601, "2001-12-31", {
      retirement: { preTax: 100000.1, afterTax: 5000 },
      portfolio: { preTax: 20000.2, hsa: 3000, afterTax: 40000 },
    }),
    closedYear(602, "2002-12-31", {
      retirement: { preTax: 110000, taxFree: 7000 },
      portfolio: { afterTax: 41000 },
    }),
  ],
};

/** Each table's parent categories by row id, and each closed year's split, after the tag. */
export const AFTER = {
  performance_accounts: {
    201: "Retirement",
    202: "Retirement",
    203: "Retirement",
    204: "Retirement",
    205: "Portfolio",
    206: "Retirement",
    207: "Retirement",
  },
  contribution_accounts: {
    301: "Retirement",
    302: "Retirement",
    303: "Portfolio",
    304: "Retirement",
  },
  portfolio_accounts: {
    401: "Retirement",
    402: "Retirement",
    403: "Portfolio",
  },
  account_performance: { 501: "Retirement", 502: "Portfolio" },
  net_worth_annual: {
    601: {
      retirement: { preTax: 120000.3, afterTax: 5000, hsa: 3000 },
      portfolio: { afterTax: 40000 },
    },
    602: {
      retirement: { preTax: 110000, taxFree: 7000 },
      portfolio: { afterTax: 41000 },
    },
  },
};

export const CONVERTED = Object.keys(AFTER);

/** The household's rows as AFTER reads them; a table's other rows are left out. */
export const shown = (tables: Record<string, readonly unknown[]>) =>
  Object.fromEntries(
    CONVERTED.map((table) => {
      const ours = new Set(BEFORE[table]!.map((r) => r["id"]));
      const rows = (tables[table] as Row[]).filter((r) =>
        ours.has(Number(r["id"])),
      );
      return [
        table,
        Object.fromEntries(
          rows.map((r) => {
            const split = r["portfolio_by_tax_location"];
            return [
              Number(r["id"]),
              r["parent_category"] ??
                (typeof split === "string" ? JSON.parse(split) : split),
            ];
          }),
        ),
      ];
    }),
  );

/** The household with a match on both of the job's 401(k) lines, one under each category. */
export const TWO_MATCHES: Tables = {
  ...BEFORE,
  contribution_accounts: [
    ...BEFORE["contribution_accounts"]!.filter((r) => r["id"] !== 304),
    contribution(304, "401k", "Retirement", null, "percent_of_contribution"),
  ],
};
