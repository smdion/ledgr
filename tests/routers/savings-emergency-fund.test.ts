/** The emergency fund mark: setting a fund moves it, only that save writes it, and stored data
 *  with two marked funds reads as one, the same for every reader. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import {
  EMERGENCY_FUND_NESTING_REFUSAL,
  EMERGENCY_FUND_REFUSALS,
} from "@/lib/config/display-labels/emergency-fund-mark";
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

const markedIds = (db: Ctx["db"]) =>
  db
    .select()
    .from(sqliteTables.savingsGoals)
    .all()
    .filter((g) => g.isEmergencyFund)
    .map((g) => g.id);

describe("savings.savingsGoals.setEmergencyFund", () => {
  it("moves the mark: the new fund gets the months target, the old one its own again", () =>
    withHousehold(async ({ db, caller }) => {
      const old = seedSavingsGoal(db, {
        name: "Reserve",
        isEmergencyFund: true,
        targetAmount: "12000",
      });
      const next = seedSavingsGoal(db, {
        name: "Rainy Day",
        targetMode: "ongoing",
        targetAmount: "900",
        targetMonths: 3,
      });
      db.insert(sqliteTables.selfLoans)
        .values({
          fromGoalId: old,
          amount: "1000.00",
          repaidAmount: "0.00",
          loanDate: "2026-01-15",
        })
        .run();
      setBalance(db, old, "8000");
      setBalance(db, next, "500");
      const before = await caller.savings.computeSummary();
      expect(before.savings.totalSaved).toBe(9_500);

      await caller.savings.savingsGoals.setEmergencyFund({ id: next });

      expect(markedIds(db)).toEqual([next]);
      const after = await caller.savings.computeSummary();
      expect(after.efund).toMatchObject({
        rawBalance: 500,
        outstandingSelfLoans: 0,
        targetMonths: 3,
        targetAmount: 6_000,
      });
      expect(after.goals.find((g) => g.id === next)?.targetMode).toBe("fixed");
      expect(after.savings.goals.find((g) => g.goalId === old)).toMatchObject({
        current: 8_000,
        target: 12_000,
      });
      // The $1,000 lent from the old fund is no longer counted as back in it.
      expect(after.savings.totalSaved).toBe(8_500);
    }));

  it("leaves one mark where stored data had several, a deactivated fund's included", () =>
    withHousehold(async ({ db, caller }) => {
      const mark = { isEmergencyFund: true };
      seedSavingsGoal(db, { name: "First", ...mark });
      seedSavingsGoal(db, { name: "Retired", ...mark, isActive: false });
      const next = seedSavingsGoal(db, { name: "Next" });
      await caller.savings.savingsGoals.setEmergencyFund({ id: next });
      expect(markedIds(db)).toEqual([next]);
    }));

  it("refuses a fund that can't hold it, and the mark stays where it was", () =>
    withHousehold(async ({ db, caller }) => {
      const old = seedSavingsGoal(db, { name: "Old", isEmergencyFund: true });
      const home = seedSavingsGoal(db, { name: "Home" });
      const roof = seedSavingsGoal(db, { name: "Roof", parentGoalId: home });
      const off = seedSavingsGoal(db, { name: "Off", isActive: false });
      for (const [id, refusal] of [
        [home, "holds_goals"],
        [roof, "inside_fund"],
        [off, "inactive"],
      ] as const)
        await expect(
          caller.savings.savingsGoals.setEmergencyFund({ id }),
        ).rejects.toMatchObject({
          code: "BAD_REQUEST",
          message: EMERGENCY_FUND_REFUSALS[refusal],
        });
      await expect(
        caller.savings.savingsGoals.setEmergencyFund({ id: 999_999 }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(markedIds(db)).toEqual([old]);
    }));

  it("no other save writes the mark, as a page loaded before it moved would send it", () =>
    withHousehold(async ({ db, caller }) => {
      const old = seedSavingsGoal(db, { name: "Old", isEmergencyFund: true });
      const next = seedSavingsGoal(db, { name: "Next" });
      await caller.savings.savingsGoals.setEmergencyFund({ id: next });
      const stale = { id: old, name: "Old", isEmergencyFund: true };
      await caller.savings.savingsGoals.update(stale);
      const added = { name: "Added", isEmergencyFund: true };
      await caller.savings.savingsGoals.create(added);
      expect(markedIds(db)).toEqual([next]);
    }));

  it("the emergency fund takes no goals and goes inside no fund", () =>
    withHousehold(async ({ db, caller }) => {
      const efund = seedSavingsGoal(db, { name: "E", isEmergencyFund: true });
      const home = seedSavingsGoal(db, { name: "Home" });
      const refused = {
        code: "BAD_REQUEST",
        message: EMERGENCY_FUND_NESTING_REFUSAL,
      };
      const { create, update } = caller.savings.savingsGoals;
      await expect(
        create({ name: "Roof", parentGoalId: efund }),
      ).rejects.toMatchObject(refused);
      await expect(
        update({ id: home, name: "Home", parentGoalId: efund }),
      ).rejects.toMatchObject(refused);
      await expect(
        update({ id: efund, name: "E", parentGoalId: home }),
      ).rejects.toMatchObject(refused);
      expect((await create({ name: "Roof", parentGoalId: home })).id).toEqual(
        expect.any(Number),
      );
    }));
});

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
