/**
 * budget.computeProfileTotals' annual total is the Budget page's: the one
 * computeBudgetAnnualTotal that budget.computeActiveSummary's
 * weightedAnnualTotal reads. A stored columnMonths of [] weights no column,
 * so the profile is one column all year there, not $0.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createTestCallerFor,
  seedAppSetting,
  seedBudgetItem,
  seedStandardDataset,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { budgetRouter } from "@/server/routers/budget";

const createTestCaller = createTestCallerFor({ budget: budgetRouter });

let t: Awaited<ReturnType<typeof createTestCaller>>;

beforeEach(async () => {
  t = await createTestCaller();
});

afterEach(() => t.cleanup());

/** The one active profile, two columns, one item of $1,000 and $1,500 a month. */
function seedProfile(columnMonths: number[] | null): number {
  const { id } = t.db
    .insert(schema.budgetProfiles)
    .values({
      name: "Plan",
      isActive: true,
      columnLabels: ["Lean", "Full"],
      columnMonths,
    })
    .returning({ id: schema.budgetProfiles.id })
    .get();
  seedBudgetItem(t.db, id, { amounts: [1000, 1500] });
  return id;
}

describe("budget.computeProfileTotals annual total", () => {
  it.each([
    ["[] (no weights)", [], 12_000],
    ["null (one column)", null, 12_000],
    ["[6, 6]", [6, 6], 15_000],
  ])(
    "columnMonths %s: the Budget page's total",
    async (_label, columnMonths, expected) => {
      const id = seedProfile(columnMonths);
      const [listed] = await t.caller.budget.computeProfileTotals();
      const page = await t.caller.budget.computeActiveSummary();
      expect(listed!.id).toBe(id);
      expect(listed!.annualTotal).toBe(expected);
      expect(page.weightedAnnualTotal).toBe(expected);
    },
  );

  it("columnMonths []: every read returns no blend (null), as for one column", async () => {
    seedProfile([]);
    const [choice] = await t.caller.budget.listProfileChoices();
    const [listed] = await t.caller.budget.computeProfileTotals();
    const page = await t.caller.budget.computeActiveSummary();
    expect(choice!.columnMonths).toBeNull();
    expect(listed!.columnMonths).toBeNull();
    expect(page.columnMonths).toBeNull();
  });

  it("columnMonths []: adding a column keeps it one column, not a blend", async () => {
    const id = seedProfile([]);
    await t.caller.budget.addColumn({ label: "Extra", profileId: id });
    const [listed] = await t.caller.budget.computeProfileTotals();
    expect(listed!.columnMonths).toBeNull();
    expect(listed!.annualTotal).toBe(12_000);
  });
});

describe("budget.computeProfileTotals at the active budget column", () => {
  /** A household with pay and the second budget column active. Its active budget, "Plan", has
   *  $1,000 and $1,500 columns; its "Main Budget" has one column, $2,800, and a $500 goal. */
  function seedTwoBudgets(columnMonths: number[] | null) {
    const { profileId: oneColumnId } = seedStandardDataset(t.db);
    t.db.update(schema.budgetProfiles).set({ isActive: false }).run();
    const planId = seedProfile(columnMonths);
    seedAppSetting(t.db, SK_BUDGET_ACTIVE_COLUMN, 1);
    return { planId, oneColumnId };
  }
  const totalsById = async (input?: { selectedColumn: number }) =>
    new Map(
      (await t.caller.budget.computeProfileTotals(input)).map((p) => [p.id, p]),
    );

  it("each budget's spending and Unspent are at that column, as its page shows", async () => {
    const { planId, oneColumnId } = seedTwoBudgets(null);
    const totals = await totalsById();
    for (const [id, monthly, savings] of [
      [planId, 1500, 0],
      // One column only: the active column past its last reads its last.
      [oneColumnId, 2800, 500],
    ] as const) {
      const listed = totals.get(id)!;
      const page = await t.caller.budget.computeActiveSummary({
        profileId: id,
        selectedColumn: 1,
      });
      expect(page.weightedAnnualTotal).toBe(monthly * 12);
      expect(listed.annualTotal).toBe((monthly + savings) * 12);
      expect(listed.monthlyTotal).toBe(monthly);
      expect(listed.netMonthly).toBeGreaterThan(0);
      expect(listed.unspentMonthly).toBeCloseTo(
        listed.netMonthly! - monthly - savings,
        6,
      );
    }
  });

  it("month weights blend every column, whichever is active", async () => {
    const { planId } = seedTwoBudgets([6, 6]);
    expect((await totalsById()).get(planId)!.annualTotal).toBe(15_000);
  });

  it("a page's own column wins over the saved one", async () => {
    const { planId } = seedTwoBudgets(null);
    const totals = await totalsById({ selectedColumn: 0 });
    expect(totals.get(planId)!.annualTotal).toBe(12_000);
  });
});
