/**
 * An invented household holding every value the held-values tag converts, held by the restore step
 * and the real migrator on SQLite and PostgreSQL to one list.
 */
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const TAG = "0029_v0128_held_values";

const PERSON = 701;
const JOB = 711;

const setting = (id: number, inflation: string, rates: Row) => ({
  id,
  profile_id: id,
  person_id: PERSON,
  return_after_retirement: "0.050000",
  annual_inflation: inflation,
  ...rates,
});

const contribution = (id: number, type: string, terms: Row) => ({
  id,
  person_id: PERSON,
  job_id: JOB,
  account_type: type,
  parent_category: "Retirement",
  tax_treatment: "pre_tax",
  ownership: "individual",
  employer_match_type: "percent_of_contribution",
  ...terms,
});

/** A profile entry, which always sets the household's own contribution. */
const entry = (match: Row = {}) => ({
  contributionValue: "5",
  contributionMethod: "percent_of_salary",
  ...match,
});

const scenario = (params: Row) => ({
  currentProfileId: 4,
  currentBudgetColumn: 0,
  currentExpenseOverride: null,
  relocationProfileId: 4,
  relocationBudgetColumn: 0,
  relocationExpenseOverride: null,
  yearAdjustments: [],
  largePurchases: [],
  currentContributionProfileId: null,
  relocationContributionProfileId: null,
  moveYear: null,
  ...params,
});

const PLAIN_SCENARIO = scenario({
  currentExpenseOverride: 0,
  relocationExpenseOverride: 3500,
  yearAdjustments: [{ year: 2030, monthlyExpenses: 0 }],
  largePurchases: [
    { name: "Example", purchasePrice: 1000, loanRate: 1, purchaseYear: 2031 },
  ],
});

const fund = (id: number, priority: number, active: boolean) => ({
  id,
  name: `Example ${id}`,
  priority,
  is_active: active,
  is_emergency_fund: true,
});

/** The household before the tag, in the order its rows can be inserted; JSON as values. */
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
  retirement_profiles: [801, 802, 803].map((id) => ({
    id,
    name: `Example ${id}`,
  })),
  retirement_settings: [
    setting(801, "0.350000", {
      post_retirement_inflation: "-0.500000",
      tax_multiplier: "5.000",
    }),
    setting(802, "-0.200000", {
      post_retirement_inflation: "0.400000",
      tax_multiplier: "-1.000",
    }),
    setting(803, "0.200000", {
      post_retirement_inflation: null,
      tax_multiplier: "3.000",
    }),
  ],
  retirement_profile_people: [
    { id: 811, profile_id: 801, salary_annual_increase: "-1.200000" },
    { id: 812, profile_id: 802, salary_annual_increase: "-1.000000" },
    { id: 813, profile_id: 803, salary_annual_increase: null },
  ].map((r) => ({
    ...r,
    person_id: PERSON,
    retirement_age: 65,
    end_age: 90,
  })),
  contribution_accounts: [
    contribution(301, "401k", {
      employer_match_rate: "-0.500000",
      employer_max_match_pct: "0.060000",
    }),
    contribution(302, "403b", {
      employer_match_rate: "0.500000",
      employer_max_match_pct: "-0.030000",
    }),
    contribution(303, "ira", {
      employer_match_type: "dollar_match",
      employer_match_value: "-1500.00",
    }),
    contribution(304, "hsa", {
      employer_match_rate: "0.500000",
      employer_max_match_pct: "0.040000",
    }),
    contribution(305, "brokerage", {
      person_id: null,
      job_id: null,
      ownership: "joint",
      employer_match_type: "none",
      is_payroll_deducted: true,
    }),
    // Its job pays it, so it can come off a paycheck.
    contribution(306, "brokerage", {
      ownership: "joint",
      employer_match_type: "none",
      is_payroll_deducted: true,
    }),
  ],
  contribution_profiles: [
    {
      id: 821,
      name: "Example 1",
      contribution_active_fields: {
        contributionAccounts: {
          301: entry(),
          302: entry({ employerMaxMatchPct: "0.05" }),
          303: entry({ employerMatchValue: "-20" }),
          304: entry({ employerMatchRate: "-0.25" }),
        },
      },
    },
    {
      id: 822,
      name: "Example 2",
      contribution_active_fields: {
        contributionAccounts: {
          301: entry({ employerMatchType: "none" }),
          302: entry({
            employerMatchType: "dollar_match",
            employerMatchValue: "1000",
          }),
          303: entry({
            employerMatchType: "percent_of_contribution",
            employerMatchRate: "0.25",
          }),
          304: entry({ employerMaxMatchPct: "-0.04" }),
        },
      },
    },
  ],
  budget_profiles: [
    { id: 4, name: "Example", column_labels: ["A", "B", "C", "D"] },
  ],
  budget_items: [
    [831, ["500", 20, "-20.25", 0]],
    [832, [1, 2, 3, 4]],
  ].map(([id, amounts]) => ({
    id,
    profile_id: 4,
    category: "Example",
    subcategory: `Line ${String(id)}`,
    amounts,
  })),
  relocation_scenarios: [
    {
      id: 841,
      name: "Example 1",
      params: scenario({
        currentExpenseOverride: -100,
        relocationExpenseOverride: -0.01,
        yearAdjustments: [
          { year: 2030, monthlyExpenses: -5 },
          { year: 2031, monthlyExpenses: 4000 },
          {
            year: 2032,
            monthlyExpenses: -5,
            budget: { profileId: 4, column: 0 },
          },
        ],
        largePurchases: [
          {
            name: "Example",
            purchasePrice: -1000,
            downPaymentPercent: 1.5,
            loanRate: -0.06,
            loanTermYears: 60.4,
            ongoingMonthlyCost: -20,
            saleProceeds: 500,
            purchaseYear: 2031,
          },
        ],
      }),
    },
    { id: 842, name: "Example 2", params: PLAIN_SCENARIO },
  ],
  savings_goals: [fund(851, 2, true), fund(852, 1, true), fund(853, 0, false)],
  app_settings: [
    { id: 991, key: "version_auto_schedule", value: '"hourly"' },
    { id: 992, key: "version_auto_cron", value: '"0 3 * * *"' },
  ],
};

const terms = (value: number | null, rate: number | null, cap: number | null) =>
  ({ value, rate, cap }) as const;

/** `BEFORE` as the tag leaves it, as `shown` reads it. */
export const AFTER = {
  settings: [
    [0.2, -0.1, 3],
    [-0.1, 0.2, 0],
    [0.2, null, 3],
  ],
  raises: [-1, -1, null],
  accounts: [
    [301, "percent_of_contribution", terms(null, 0, 0.06)],
    [302, "percent_of_contribution", terms(null, 0, null)],
    [303, "dollar_match", terms(0, null, null)],
    [304, "percent_of_contribution", terms(null, 0.5, 0.04)],
    [305, "none", terms(null, null, null)],
    [306, "none", terms(null, null, null)],
  ],
  onPayroll: [306],
  entries: [
    {
      301: entry(),
      302: entry({ employerMaxMatchPct: 0.05, employerMatchRate: 0.5 }),
      303: entry({ employerMatchValue: 0 }),
      304: entry({ employerMatchRate: 0 }),
    },
    {
      301: entry({ employerMatchType: "none" }),
      302: entry({
        employerMatchType: "dollar_match",
        employerMatchValue: 1000,
      }),
      303: entry({
        employerMatchType: "percent_of_contribution",
        employerMatchRate: 0.25,
      }),
      304: entry({ employerMatchRate: 0, employerMaxMatchPct: 0 }),
    },
  ].map((entries) =>
    Object.fromEntries(
      Object.entries(entries).map(([id, e]) => [
        id,
        { ...e, contributionValue: 5 },
      ]),
    ),
  ),
  amounts: [
    [500, 20, -20.25, 0],
    [1, 2, 3, 4],
  ],
  scenarios: [
    scenario({
      yearAdjustments: [
        { year: 2031, monthlyExpenses: 4000 },
        {
          year: 2032,
          monthlyExpenses: -5,
          budget: { profileId: 4, column: 0 },
        },
      ],
      largePurchases: [
        {
          name: "Example",
          purchasePrice: 0,
          downPaymentPercent: 1,
          loanRate: 0,
          loanTermYears: 50,
          ongoingMonthlyCost: 0,
          saleProceeds: 500,
          purchaseYear: 2031,
        },
      ],
    }),
    PLAIN_SCENARIO,
  ],
  emergencyFunds: [852],
  versionSettings: ["version_auto_cron"],
};

const parsed = (v: unknown): unknown =>
  typeof v === "string" ? JSON.parse(v) : v;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const NUMERIC = [
  "contributionValue",
  "employerMatchValue",
  "employerMatchRate",
  "employerMaxMatchPct",
];

/** The household's rows as AFTER reads them. */
export function shown(tables: Record<string, readonly unknown[]>) {
  const rows = (table: string) =>
    (tables[table] as Row[]).toSorted(
      (a, b) => Number(a["id"]) - Number(b["id"]),
    );
  const isOn = (v: unknown) => v === true || Number(v) === 1;
  return {
    settings: rows("retirement_settings").map((r) => [
      num(r["annual_inflation"]),
      num(r["post_retirement_inflation"]),
      num(r["tax_multiplier"]),
    ]),
    raises: rows("retirement_profile_people").map((r) =>
      num(r["salary_annual_increase"]),
    ),
    accounts: rows("contribution_accounts").map((r) => [
      Number(r["id"]),
      r["employer_match_type"],
      {
        value: num(r["employer_match_value"]),
        rate: num(r["employer_match_rate"]),
        cap: num(r["employer_max_match_pct"]),
      },
    ]),
    onPayroll: rows("contribution_accounts")
      .filter((r) => isOn(r["is_payroll_deducted"]))
      .map((r) => Number(r["id"])),
    entries: rows("contribution_profiles")
      .filter((r) => [821, 822].includes(Number(r["id"])))
      .map((r) => {
        const fields = parsed(r["contribution_active_fields"]) as {
          contributionAccounts: Record<string, Row>;
        };
        return Object.fromEntries(
          Object.entries(fields.contributionAccounts).map(([id, e]) => [
            id,
            Object.fromEntries(
              Object.entries(e).map(([k, v]) => [
                k,
                NUMERIC.includes(k) ? num(v) : v,
              ]),
            ),
          ]),
        );
      }),
    amounts: rows("budget_items").map((r) => parsed(r["amounts"])),
    scenarios: rows("relocation_scenarios").map((r) => parsed(r["params"])),
    emergencyFunds: rows("savings_goals")
      .filter((r) => isOn(r["is_emergency_fund"]))
      .map((r) => Number(r["id"])),
    versionSettings: rows("app_settings")
      .map((r) => String(r["key"]))
      .filter((key) => key.startsWith("version_auto_")),
  };
}

/** `BEFORE` with each JSON column as text, as SQLite holds it. */
export const asText = (): Tables =>
  Object.fromEntries(
    Object.entries(BEFORE).map(([table, rows]) => [
      table,
      rows.map((r) =>
        Object.fromEntries(
          Object.entries(r).map(([k, v]) => [
            k,
            typeof v === "object" && v !== null ? JSON.stringify(v) : v,
          ]),
        ),
      ),
    ]),
  );
