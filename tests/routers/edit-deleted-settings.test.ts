/**
 * An edit of a row deleted meanwhile is refused (NOT_FOUND), never answered as saved: tax
 * tables, Plans, changes by year, saved Relocation comparisons and planned transactions.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCallerFor, seedPerson, seedSavingsGoal } from "./setup";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { savingsRouter } from "@/server/routers/savings";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
  retirement: retirementRouter,
  savings: savingsRouter,
  settings: settingsRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const id = 999_999;
const taxYear = 2026;
const EDITS: Record<
  string,
  (c: Ctx["caller"], personId: number, goalId: number) => Promise<unknown>
> = {
  "a contribution limit": (c) =>
    c.settings.contributionLimits.update({
      id,
      taxYear,
      limitType: "ira_limit",
      value: "7000",
    }),
  "a withholding table": (c) =>
    c.settings.taxBrackets.update({
      id,
      taxYear,
      filingStatus: "Single",
      w4Checkbox: false,
      brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
    }),
  "a capital gains table": (c) =>
    c.settings.ltcgBrackets.update({
      id,
      taxYear,
      filingStatus: "Single",
      brackets: [
        { threshold: 50000, rate: 0 },
        { threshold: null, rate: 0.15 },
      ],
    }),
  "a carried figure": (c) =>
    c.settings.taxData.confirm({ table: "fpl_by_household", id }),
  "a Plan": (c) => c.settings.scenarios.update({ id, name: "Lean" }),
  "a salary change by year": (c, personId) =>
    c.retirement.retirementSalaryOverrides.update({
      id,
      personId,
      projectionYear: 2030,
      overrideSalary: "90000",
    }),
  "a Retirement budget change by year": (c) =>
    c.retirement.retirementBudgetOverrides.update({
      id,
      projectionYear: 2040,
      overrideMonthlyBudget: "4000",
    }),
  "a Relocation comparison": (c) =>
    c.projection.relocationScenarios.save({
      id,
      name: "Coast",
      params: {
        currentProfileId: 1,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        relocationProfileId: 2,
        relocationBudgetColumn: 1,
        relocationExpenseOverride: null,
        yearAdjustments: [],
        largePurchases: [],
        currentContributionProfileId: null,
        relocationContributionProfileId: null,
      },
    }),
  "a planned transaction": (c, _personId, goalId) =>
    c.savings.plannedTransactions.update({
      id,
      goalId,
      transactionDate: "2026-06-01",
      amount: "250",
      description: "Trip",
    }),
};

describe("a saved setting that's gone", () => {
  let t: Ctx;
  let personId: number;
  let goalId: number;
  beforeAll(async () => {
    t = await createTestCaller();
    personId = await seedPerson(t.db, "Alex", "1990-02-10");
    goalId = seedSavingsGoal(t.db);
  });
  afterAll(() => t.cleanup());

  it.each(Object.keys(EDITS))("refuses an edit of %s", async (name) => {
    await expect(
      EDITS[name]!(t.caller, personId, goalId),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
