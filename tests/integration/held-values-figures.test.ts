/**
 * The held-values tag moves no figure: an invented household gets one value no save takes, every
 * query of the router baseline is read (but REPEATED_RUNS), the tag's converters run, and every
 * number is read again.
 * Each case names the numbers that change, which can only be the stored value itself where a page
 * shows it as saved. The automatic-version schedule has no figure: tests/db/v0128-held-values.test.ts
 * holds what runs. No case has a Salary Profile switch, where a pay raise below -100% does move one.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  runConverterSqlite,
  MIGRATION_CONVERTERS,
} from "@/lib/db/migrate/migration-converters";
import { HELD_VALUES_TAG } from "@/lib/db/migrate/v0128-held-values";
import { HOUSEHOLDS } from "../baseline/households";
import { flatten, numberTree } from "../baseline/numbers";
import {
  PROCEDURES,
  callProcedure,
  procedureName,
} from "../baseline/procedures";
import { BASELINE_NOW } from "../baseline/router-suite";
import { seedHousehold, type Caller, type SeededIds } from "../baseline/seed";
import { createTestCaller } from "../routers/setup-app";

type Case = {
  name: string;
  household: string;
  /** What puts the value there; no save can. */
  sql: (ids: SeededIds) => string[];
  /** The numbers that may differ after: a page showing the value as saved. */
  shownAsSaved?: RegExp;
};

const entryField = (accountId: number, field: string, value: string) =>
  `UPDATE contribution_profiles SET contribution_active_fields = json_set(contribution_active_fields, '$.contributionAccounts."${accountId}".${field}', '${value}')`;
const matched = `employer_match_type = 'percent_of_contribution'`;
/** Queries that run the plan `computeProjection` reads many times over: most of the test's time, on
 *  the same engine input. */
const REPEATED_RUNS =
  /\.compute(StrategyComparison|StrategyAnalysis|CoastFireSimulation)$/;
/** An account's or entry's own match terms, as the forms show them. */
const MATCH_TERMS =
  /\.(employerMatch(Rate|Value)|employerMaxMatchPct|liveMatch(Rate|Value)|liveMaxMatchPct)$/;

const CASES: Case[] = [
  {
    name: "inflation above its limit",
    household: "e2e-b",
    sql: () => [`UPDATE retirement_settings SET annual_inflation = '0.350000'`],
    shownAsSaved: /\.(annualInflation|inflationHeld\.stored)$/,
  },
  {
    name: "a Spending raise below its limit",
    household: "e2e-b",
    sql: () => [
      `UPDATE retirement_settings SET post_retirement_inflation = '-0.500000'`,
    ],
    shownAsSaved: /\.spendingRaise$/,
  },
  {
    name: "a tax multiplier above its limit",
    household: "e2e-b",
    sql: () => [`UPDATE retirement_settings SET tax_multiplier = '5.000'`],
    shownAsSaved: /\.taxMultiplier$/,
  },
  {
    name: "a pay raise below -100%",
    household: "e2e-b",
    sql: () => [
      `UPDATE retirement_profile_people SET salary_annual_increase = '-1.200000'`,
    ],
    // Projection Health and a year's "Your rate" say the raise as saved.
    shownAsSaved:
      /\.(salaryAnnualIncrease|salaryRaise|growingPay\[\d\]\.rate|rates\[2\]\.yourRate)$/,
  },
  {
    name: "percent matches with a rate below 0",
    household: "e2e-b",
    sql: () => [
      `UPDATE contribution_accounts SET employer_match_rate = '-0.500000' WHERE ${matched}`,
    ],
    shownAsSaved: MATCH_TERMS,
  },
  {
    name: "a match cap below 0, with the profile's own cap over one of them",
    household: "e2e-b",
    sql: (ids) => [
      `UPDATE contribution_accounts SET employer_max_match_pct = '-0.030000' WHERE ${matched}`,
      entryField(ids.contrib[0]!, "employerMaxMatchPct", "0.04"),
    ],
    shownAsSaved: MATCH_TERMS,
  },
  {
    name: "a match below 0 beside a second split's own match",
    household: "e2e-b",
    sql: (ids) => [
      `UPDATE contribution_accounts SET employer_match_rate = '-0.500000' WHERE id = ${ids.contrib[0]}`,
      `INSERT INTO contribution_accounts (id, job_id, person_id, account_type, parent_category, tax_treatment, employer_match_type, performance_account_id, ownership)
       SELECT 9001, job_id, person_id, account_type, parent_category, 'tax_free', 'none', performance_account_id, ownership FROM contribution_accounts WHERE id = ${ids.contrib[0]}`,
      entryField(9001, "contributionValue", "2"),
      entryField(9001, "contributionMethod", "percent_of_salary"),
      entryField(9001, "employerMatchType", "percent_of_contribution"),
      entryField(9001, "employerMatchRate", "1"),
    ],
    shownAsSaved: MATCH_TERMS,
  },
  {
    name: "a flat match below 0",
    household: "ws-h3",
    sql: () => [
      `UPDATE contribution_accounts SET employer_match_value = '-1500.00' WHERE employer_match_type = 'fixed_annual'`,
    ],
    shownAsSaved: MATCH_TERMS,
  },
  {
    name: "a profile's own match below 0",
    household: "e2e-b",
    sql: (ids) => [
      entryField(ids.contrib[0]!, "employerMatchRate", "-0.25"),
      entryField(ids.contrib[1]!, "employerMaxMatchPct", "-0.04"),
    ],
    shownAsSaved: MATCH_TERMS,
  },
  {
    name: "a joint account with no job, paid through payroll",
    household: "e2e-b",
    sql: () => [
      `UPDATE contribution_accounts SET is_payroll_deducted = 1 WHERE ownership = 'joint' AND job_id IS NULL`,
    ],
  },
  {
    name: "budget amounts saved as text",
    household: "e2e-b",
    sql: () => [
      `UPDATE budget_items SET amounts = '["' || json_extract(amounts, '$[0]') || '"]'`,
    ],
  },
  {
    name: "two emergency funds",
    household: "e2e-b",
    sql: () => [`UPDATE savings_goals SET is_emergency_fund = 1`],
  },
  {
    name: "a Relocation comparison with amounts outside their limits",
    household: "e2e-b",
    sql: (ids) => [
      `INSERT INTO relocation_scenarios (name, params) VALUES ('Example', '${JSON.stringify(
        {
          currentProfileId: ids.budgetProfile,
          currentBudgetColumn: 0,
          currentExpenseOverride: -100,
          relocationProfileId: ids.budgetProfile,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: -1,
          yearAdjustments: [
            { year: 2028, monthlyExpenses: -500 },
            { year: 2029, monthlyExpenses: 3500 },
          ],
          largePurchases: [
            {
              name: "Example",
              purchasePrice: 90000,
              downPaymentPercent: 0.2,
              loanRate: -0.06,
              loanTermYears: 60.4,
              ongoingMonthlyCost: -20,
              saleProceeds: -500,
              purchaseYear: 2030,
            },
          ],
          currentContributionProfileId: ids.contributionProfile,
          relocationContributionProfileId: ids.contributionProfile,
          moveYear: 2028,
        },
      )}')`,
    ],
    // The comparison itself, and the notes that name each amount read differently.
    shownAsSaved:
      /^projection\.relocationScenarios\.list |: FI projection \$\.(notes|reasons)\[/,
  },
];

describe.each(CASES)("$name", ({ household: key, sql, shownAsSaved }) => {
  const household = HOUSEHOLDS.find((h) => h.key === key)!;
  let harness: Awaited<ReturnType<typeof createTestCaller>>;
  let ids: SeededIds;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network disabled in this test"))),
    );
    harness = await createTestCaller();
    ids = await seedHousehold(harness.caller, household);
    for (const statement of sql(ids)) harness.sqlite.exec(statement);
  }, 120_000);

  afterAll(() => {
    harness.cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Every number the queries give, with no cached run to answer for one. */
  async function everyNumber(caller: Caller) {
    harness.sqlite.exec("DELETE FROM projection_cache");
    const answers: [string, unknown][] = [];
    for (const p of PROCEDURES) {
      if (REPEATED_RUNS.test(p.path)) continue;
      const input = p.input?.({ household, ids });
      if (input !== null)
        answers.push([procedureName(p), await callProcedure(caller, p, input)]);
    }
    // Relocation reads its saved comparisons from the request, as the page sends them.
    for (const { params } of await caller.projection.relocationScenarios.list())
      if (params) {
        const { moveYear, ...sides } = params;
        answers.push(
          [
            "saved comparison: analysis",
            await caller.projection.computeRelocationAnalysis(params),
          ],
          [
            "saved comparison: FI projection",
            await caller.projection.computeRelocationFiProjection({
              ...sides,
              moveYear,
              salaryProfileId: ids.salaryProfile,
            }),
          ],
        );
      }
    return Object.fromEntries(
      answers.flatMap(([name, value]) =>
        Object.entries(flatten(numberTree(value))).map(([at, n]) => [
          `${name} ${at}`,
          n,
        ]),
      ),
    );
  }

  it("moves no figure", async () => {
    const before = await everyNumber(harness.caller);
    const run = runConverterSqlite(
      harness.sqlite,
      MIGRATION_CONVERTERS,
      HELD_VALUES_TAG,
      "afterSql",
    );
    expect(run?.updates).toBeGreaterThan(0);
    const after = await everyNumber(harness.caller);
    const moved = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((at) => before[at] !== after[at])
      .filter((at) => !shownAsSaved?.test(at))
      .map((at) => `${at}: ${before[at]} -> ${after[at]}`);
    expect(moved).toEqual([]);
  }, 300_000);
});
