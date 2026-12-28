/**
 * A budget edit of a linked contribution that can't be saved says so: the single edit refuses,
 * the batch lists the cell in `skipped` with its reason, and nothing stored changes.
 * Fictional household.
 */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import {
  adminSession,
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";
import type { LinkedEditRefusal } from "@/lib/config/display-labels/budget-saves";
import * as schema from "@/lib/db/schema-sqlite";
import { budgetRouter } from "@/server/routers/budget";

const createTestCaller = createTestCallerFor({ budget: budgetRouter });

type Case = {
  /** Each current job's pay schedule; two make the account joint. */
  jobs: ("biweekly" | "monthly" | "no salary entered")[];
  entry: Record<string, unknown>;
  reason: LinkedEditRefusal | undefined;
  says?: RegExp;
};
const PER_CHECK = {
  contributionMethod: "fixed_per_period",
  contributionValue: "100",
};
const NO_SCHEDULE = {
  reason: "no-pay-schedule",
  says: /no single pay schedule applies/,
} as const;

const CASES: [string, Case][] = [
  ["no current job", { jobs: [], entry: PER_CHECK, ...NO_SCHEDULE }],
  [
    "a job with no salary in the Salary Profile",
    {
      jobs: ["no salary entered"],
      entry: PER_CHECK,
      reason: "no-pay-schedule",
      says: /no salary in the Salary Profile.*Profiles → Salary/,
    },
  ],
  [
    "jobs on different pay schedules",
    { jobs: ["biweekly", "monthly"], entry: PER_CHECK, ...NO_SCHEDULE },
  ],
  [
    "a percent of pay",
    {
      jobs: ["biweekly"],
      entry: {
        contributionMethod: "percent_of_salary",
        contributionValue: "5",
      },
      reason: "percent-of-pay",
      says: /set as a percent of pay/,
    },
  ],
  [
    "an entry this version can't read",
    {
      jobs: ["biweekly"],
      entry: {
        contributionMethod: "fixed_monthly",
        contributionValue: "100",
        employerMatchType: "from_a_newer_ledgr",
      },
      reason: "unreadable-entry",
      says: /can't read/,
    },
  ],
  [
    "a job's one pay schedule",
    { jobs: ["biweekly"], entry: PER_CHECK, reason: undefined },
  ],
];

async function setUp({ jobs, entry }: Case) {
  const ctx = await createTestCaller(adminSession);
  const { db, sqlite } = ctx;
  const alex = await seedPerson(db, "Alex");
  const sam = await seedPerson(db, "Sam");
  jobs.forEach((payPeriod, i) => {
    const personId = i === 0 ? alex : sam;
    if (payPeriod !== "no salary entered") seedJob(db, personId, { payPeriod });
    else
      db.insert(schema.jobs)
        .values({ personId, employerName: "TestCo", startDate: "2020-01-01" })
        .run();
  });
  const joint = jobs.length > 1;
  const accountId = seedContributionAccount(db, {
    personId: joint ? null : alex,
    ownership: joint ? "joint" : "individual",
    jobId: null,
    isPayrollDeducted: false,
    accountType: "brokerage",
    parentCategory: "Portfolio",
    taxTreatment: "after_tax",
  });
  const contributionProfileId = seedContributionProfile(db, { name: "Linked" });
  const raw = {
    contributionAccounts: { [String(accountId)]: entry },
    deductions: {},
  };
  sqlite
    .prepare(
      "UPDATE contribution_profiles SET contribution_active_fields = ? WHERE id = ?",
    )
    .run(JSON.stringify(raw), contributionProfileId);
  const budgetId = await seedBudgetProfile(db);
  const linked = seedBudgetItem(db, budgetId, {
    subcategory: "Investing",
    contributionAccountId: accountId,
  });
  const plain = seedBudgetItem(db, budgetId, { subcategory: "Groceries" });
  const stored = (): unknown =>
    JSON.parse(
      (
        sqlite
          .prepare(
            "SELECT contribution_active_fields AS f FROM contribution_profiles WHERE id = ?",
          )
          .get(contributionProfileId) as { f: string }
      ).f,
    );
  const selection = { contribution: contributionProfileId };
  return { ...ctx, linked, plain, raw, stored, selection };
}

describe("a budget edit of a linked contribution", () => {
  it.each(CASES)("the batch, with %s", async (_what, c) => {
    const t = await setUp(c);
    try {
      const result = await t.caller.budget.updateItemAmounts({
        updates: [
          { id: t.linked, colIndex: 0, amount: 260 },
          { id: t.plain, colIndex: 0, amount: 80 },
        ],
        selection: t.selection,
      });
      const saved = c.reason === undefined;
      expect(result.skipped).toEqual(
        saved ? [] : [{ id: t.linked, colIndex: 0, reason: c.reason }],
      );
      expect(result.updated).toBe(saved ? 2 : 1);
      expect(result.updatedItems).toBe(saved ? 2 : 1);
      if (saved) expect(t.stored()).not.toEqual(t.raw);
      else expect(t.stored()).toEqual(t.raw);
    } finally {
      t.cleanup();
    }
  });

  it.each(CASES)("the single edit, with %s", async (_what, c) => {
    const t = await setUp(c);
    try {
      const edit = t.caller.budget.updateItemAmount({
        id: t.linked,
        colIndex: 0,
        amount: 260,
        selection: t.selection,
      });
      if (c.says) {
        await expect(edit).rejects.toThrow(c.says);
        expect(t.stored()).toEqual(t.raw);
      } else {
        await edit;
        expect(t.stored()).not.toEqual(t.raw);
      }
    } finally {
      t.cleanup();
    }
  });
});
