/**
 * budget.computeProfileTotals' annual total is the Budget page's: the one
 * computeBudgetAnnualTotal that budget.computeActiveSummary's
 * weightedAnnualTotal reads. A stored columnMonths of [] weights no column,
 * so the profile is one column all year there, not $0.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestCallerFor, seedBudgetItem } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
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
