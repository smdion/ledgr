/**
 * An edit of a row deleted meanwhile is refused (NOT_FOUND), never answered as saved, and
 * writes nothing: budget lines and budget profiles.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCallerFor, seedBudgetItem } from "./setup";
import { budgetRouter } from "@/server/routers/budget";
import { mortgageRouter } from "@/server/routers/mortgage";
import { syncRouter } from "@/server/routers/sync";

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  mortgage: mortgageRouter,
  sync: syncRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const id = 999_999;
const EDITS: Record<string, (c: Ctx["caller"]) => Promise<unknown>> = {
  "a budget line's category": (c) =>
    c.budget.moveItem({ id, newCategory: "Home" }),
  "a budget line's essential mark": (c) =>
    c.budget.updateItemEssential({ id, isEssential: true }),
  "a budget line's contribution link": (c) =>
    c.budget.unlinkContributionAccount({ budgetItemId: id }),
  "a budget profile's name": (c) =>
    c.budget.renameProfile({ id, name: "Lean" }),
  "a budget line's group from the budget app": (c) =>
    c.sync.moveBudgetItemToApiGroup({
      budgetItemId: id,
      apiGroupName: "Bills",
      service: "ynab",
    }),
};

describe("a budget row that's gone", () => {
  let t: Ctx;
  beforeAll(async () => {
    t = await createTestCaller();
  });
  afterAll(() => t.cleanup());

  it.each(Object.keys(EDITS))("refuses an edit of %s", async (name) => {
    await expect(EDITS[name]!(t.caller)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("keeps a loan's line when the line picked in its place is gone", async () => {
    const { caller, db } = t;
    const profile = await caller.budget.createProfile({ name: "Household" });
    const loan = await caller.mortgage.mortgageLoans.create({
      name: "Home",
      isActive: true,
      principalAndInterest: "1500",
      interestRate: "0.05",
      termYears: 30,
      originalLoanAmount: "280000",
      firstPaymentDate: "2022-09-01",
      propertyValuePurchase: "350000",
    });
    const itemId = seedBudgetItem(db, profile.id, { subcategory: "Mortgage" });
    const pick = { budgetProfileId: profile.id, loanId: loan!.id };
    await caller.budget.setMortgageItem({ ...pick, itemId });
    await expect(
      caller.budget.setMortgageItem({ ...pick, itemId: id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const { budgets } = await caller.budget.listMortgageItemChoices({
      loanId: loan!.id,
    });
    expect(budgets.map((b) => b.linkedItemId)).toEqual([itemId]);
  });
});
