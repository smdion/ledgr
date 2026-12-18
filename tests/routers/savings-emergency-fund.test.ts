/** The emergency fund mark: stored data can mark two funds, and every reader takes the same one. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import * as sqliteTables from "@/lib/db/schema-sqlite";
import { savingsRouter } from "@/server/routers/savings";
import {
  adminSession,
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedSavingsGoal,
} from "./setup";

const createTestCaller = createTestCallerFor({ savings: savingsRouter });
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

async function withHousehold(run: (ctx: Ctx) => Promise<void>) {
  const ctx = await createTestCaller(adminSession);
  try {
    const budget = await seedBudgetProfile(ctx.db, "Budget", true);
    seedBudgetItem(ctx.db, budget, { isEssential: true, amounts: [2_000] });
    await run(ctx);
  } finally {
    ctx.cleanup();
  }
}

const setBalance = (db: Ctx["db"], goalId: number, balance: string) =>
  db
    .insert(sqliteTables.savingsMonthly)
    .values({ goalId, monthDate: "2026-01-01", balance })
    .run();

describe("two funds stored as the emergency fund", () => {
  it("only the first by priority reads as it; the other keeps its own balance and target", () =>
    withHousehold(async ({ db, caller }) => {
      // The lower id has the later priority, so the two orders disagree.
      const later = seedSavingsGoal(db, {
        name: "Rainy Day",
        isEmergencyFund: true,
        priority: 2,
        targetAmount: "900",
      });
      const first = seedSavingsGoal(db, {
        name: "Reserve",
        isEmergencyFund: true,
        priority: 1,
        targetMonths: 3,
      });
      setBalance(db, later, "400");
      setBalance(db, first, "5000");

      const summary = await caller.savings.computeSummary();
      expect(summary.efund).toMatchObject({
        rawBalance: 5_000,
        targetAmount: 6_000,
      });
      expect(
        summary.goals.filter((g) => g.isEmergencyFund).map((g) => g.id),
      ).toEqual([first]);
      expect(
        summary.savings.goals.find((g) => g.goalId === later),
      ).toMatchObject({ current: 400, target: 900 });
      expect(summary.savings.totalSaved).toBe(5_400);

      const listed = await caller.savings.savingsGoals.list();
      expect(listed.filter((g) => g.isEmergencyFund).map((g) => g.id)).toEqual([
        first,
      ]);
    }));
});
