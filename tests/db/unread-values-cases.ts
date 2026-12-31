/** Invented rows for the bridge's unread-values converter: settings, stored keys and rows that
 *  earlier versions wrote and nothing reads, beside ones that stay. JSON is a value here; a
 *  database takes it as text. */
type Row = Record<string, unknown>;

const RULES = [
  { from: "2026-01", to: null, splits: [{ goalId: 1, pct: 100 }] },
];
const planned = (id: number, source: string) => ({
  id,
  goal_id: 1,
  transaction_date: `2026-0${id}-01`,
  amount: "150",
  description: "Example",
  source,
});

export const BEFORE: Record<string, Row[]> = {
  app_settings: [
    { id: 901, key: "mc_custom_clamp_bounds", value: { min: -0.5, max: 0.5 } },
    { id: 902, key: "simulation_centre_on_rate_table", value: true },
    { id: 903, key: "use_salary_average_3_year", value: false },
    { id: 904, key: "living_cost_mapping", value: { Housing: ["Home"] } },
    { id: 905, key: "rbac_group_budget", value: "example" },
    { id: 906, key: "rbac_admin_group", value: "example-admins" },
    { id: 907, key: "unread_example", value: true },
  ],
  savings_goals: [{ id: 1, name: "Example" }],
  savings_planned_transactions: [
    planned(1, "manual"),
    planned(2, "rule"),
    planned(3, "rule"),
  ],
  savings_planned_tx_settlements: [
    { id: 1, planned_tx_id: 3, occurrence_month: "2026-03-01" },
  ],
  salary_profiles: [
    {
      id: 41,
      name: "Holds the keys",
      salaries: {
        "3": {
          salary: 90000,
          payPeriod: "biweekly",
          anchorPayDate: "2026-01-02",
          extraPaycheckRouting: {
            rules: RULES,
            baseNetPayPerCheck: 2400.5,
            baseYear: 2026,
            payPeriod: "biweekly",
            anchorPayDate: "2026-01-02",
            enabled: false,
          },
        },
        "4": { salary: 50000, extraPaycheckRouting: null },
      },
    },
    { id: 42, name: "Holds none", salaries: { "3": { salary: 80000 } } },
  ],
  projection_overrides: [
    {
      id: 51,
      override_type: "accumulation",
      overrides: [
        // Only a routing: the row goes.
        { year: 2030, routingMode: "waterfall", accountOrder: ["401k"] },
        // What counts beside the routing stays, a cap of 0 included.
        { year: 2031, accountSplits: { ira: 1 }, contributionRate: 0 },
        { year: 2032, taxTypeCaps: { roth: 100 }, taxSplits: { ira: 1 } },
        // A typed note stays.
        { year: 2033, accountCaps: { ira: 100 }, notes: "Example" },
        { year: 2034, contributionRate: 0.2 },
      ],
    },
    {
      id: 52,
      override_type: "decumulation",
      overrides: [{ year: 2060, withdrawalOrder: ["ira"] }],
    },
  ],
};

/** `BEFORE` as a database takes it and SQLite stores it: each JSON column as text. */
export const asText = (): Record<string, Row[]> =>
  Object.fromEntries(
    Object.entries(BEFORE).map(([table, rows]) => [
      table,
      rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([column, value]) => [
            column,
            ["value", "salaries", "overrides"].includes(column)
              ? JSON.stringify(value)
              : value,
          ]),
        ),
      ),
    ]),
  );

export const AFTER = {
  settings: ["rbac_admin_group", "unread_example"],
  planned: [1, 3],
  salaries: {
    "41": {
      "3": {
        salary: 90000,
        payPeriod: "biweekly",
        anchorPayDate: "2026-01-02",
        extraPaycheckRouting: { rules: RULES, enabled: false },
      },
      "4": { salary: 50000, extraPaycheckRouting: null },
    },
    "42": { "3": { salary: 80000 } },
  },
  changes: {
    "51": [
      { year: 2031, contributionRate: 0 },
      { year: 2032, taxSplits: { ira: 1 } },
      { year: 2033, notes: "Example" },
      { year: 2034, contributionRate: 0.2 },
    ],
    "52": [{ year: 2060, withdrawalOrder: ["ira"] }],
  },
};

/** A Salary Profile's entries as a whole restore leaves them: an older converter's result without
 *  the extra-paycheck keys the bridge takes out. */
export const withoutUnreadRouting = (salaries: unknown): unknown =>
  JSON.parse(
    JSON.stringify(salaries, (key, value: unknown) => {
      if (key !== "extraPaycheckRouting" || typeof value !== "object" || !value)
        return value;
      const {
        baseNetPayPerCheck: _pay,
        baseYear: _year,
        payPeriod: _period,
        anchorPayDate: _date,
        ...rest
      } = value as Row;
      return rest;
    }),
  );

const json = (value: unknown): unknown =>
  typeof value === "string" ? JSON.parse(value) : value;
const rowsOf = (tables: Record<string, unknown[]>, table: string) =>
  [...((tables[table] ?? []) as Row[])].sort(
    (a, b) => Number(a["id"]) - Number(b["id"]),
  );
const jsonById = (rows: Row[], column: string) =>
  Object.fromEntries(rows.map((r) => [String(r["id"]), json(r[column])]));

/** What `AFTER` lists, from a backup's tables or a database's (JSON as a value or as text). */
export const shown = (tables: Record<string, unknown[]>) => ({
  settings: rowsOf(tables, "app_settings")
    .filter((r) => Number(r["id"]) > 900)
    .map((r) => r["key"]),
  planned: rowsOf(tables, "savings_planned_transactions").map((r) => r["id"]),
  salaries: jsonById(
    rowsOf(tables, "salary_profiles").filter((r) => Number(r["id"]) > 40),
    "salaries",
  ),
  changes: jsonById(rowsOf(tables, "projection_overrides"), "overrides"),
});
