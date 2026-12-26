/**
 * Brokerage router integration tests.
 *
 * Tests goal CRUD and computeSummary (with API balance resolution)
 * using an isolated SQLite database per test suite.
 */
import "./setup-mocks";
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
  vi,
} from "vitest";
import {
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedBudgetProfile,
  seedBudgetItem,
  seedPerformanceAccount,
} from "./setup";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { brokerageRouter } from "@/server/routers/brokerage";
import { settingsRouter } from "@/server/routers/settings";
import { growthSettings } from "@/server/services/projection/engine-payload/growth-settings";

const createTestCaller = createTestCallerFor({ brokerage: brokerageRouter });
const createSettingsCaller = createTestCallerFor({ settings: settingsRouter });

describe("brokerage router", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    caller = ctx.caller;
    cleanup = ctx.cleanup;
  });

  afterAll(() => cleanup());

  // ── GOALS ──

  describe("listGoals", () => {
    it("returns empty array when no goals exist", async () => {
      const goals = await caller.brokerage.listGoals();
      expect(goals).toEqual([]);
    });
  });

  describe("createGoal", () => {
    it("creates a goal and returns it", async () => {
      const goal = await caller.brokerage.createGoal({
        name: "New Car",
        targetAmount: "25000",
        targetYear: new Date().getFullYear() + 2,
        priority: 1,
      });
      expect(goal).toBeDefined();
      expect(goal!.name).toBe("New Car");
    });

    it("creates a second goal", async () => {
      const goal = await caller.brokerage.createGoal({
        name: "Vacation",
        targetAmount: "5000",
        targetYear: new Date().getFullYear() + 1,
        priority: 2,
      });
      expect(goal).toBeDefined();
    });

    describe("takes the household's year or later as the target", () => {
      const savedTz = process.env.TZ;
      afterEach(() => {
        vi.useRealTimers();
        process.env.TZ = savedTz;
      });
      const createAt = (tz: string, instant: string, targetYear: number) => {
        process.env.TZ = tz;
        vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
        return caller.brokerage.createGoal({
          name: "Example Goal",
          targetAmount: "1000",
          targetYear,
        });
      };

      it("from 00:30 on Jan 1, last year is refused (UTC+13)", async () => {
        const newYear = "2026-12-31T11:30:00Z";
        await expect(
          createAt("Pacific/Auckland", newYear, 2026),
        ).rejects.toThrow("The target year can't be before 2027.");
        const goal = await createAt("Pacific/Auckland", newYear, 2027);
        await caller.brokerage.deleteGoal({ id: goal!.id });
      });

      it("until 23:30 on Dec 31, this year is taken (UTC-10)", async () => {
        const newYearsEve = "2027-01-01T09:30:00Z";
        const goal = await createAt("Pacific/Honolulu", newYearsEve, 2026);
        await caller.brokerage.deleteGoal({ id: goal!.id });
      });
    });
  });

  describe("listGoals (after create)", () => {
    it("returns created goals sorted by targetYear then priority", async () => {
      const goals = await caller.brokerage.listGoals();
      expect(goals.length).toBeGreaterThanOrEqual(2);
      // Vacation (year+1) should come before New Car (year+2)
      const vacIdx = goals.findIndex(
        (g: { name: string }) => g.name === "Vacation",
      );
      const carIdx = goals.findIndex(
        (g: { name: string }) => g.name === "New Car",
      );
      expect(vacIdx).toBeLessThan(carIdx);
    });
  });

  describe("updateGoal", () => {
    it("updates goal name and amount", async () => {
      const goals = await caller.brokerage.listGoals();
      const car = goals.find((g: { name: string }) => g.name === "New Car")!;
      await caller.brokerage.updateGoal({
        id: car.id,
        name: "Used Car",
        targetAmount: "15000",
      });
      const updated = await caller.brokerage.listGoals();
      const found = updated.find((g: { id: number }) => g.id === car.id)!;
      expect(found.name).toBe("Used Car");
      expect(found.targetAmount).toBe(15000);
    });
  });

  describe("deleteGoal", () => {
    it("deletes a goal", async () => {
      const goals = await caller.brokerage.listGoals();
      const vacation = goals.find(
        (g: { name: string }) => g.name === "Vacation",
      )!;
      await caller.brokerage.deleteGoal({ id: vacation.id });
      const after = await caller.brokerage.listGoals();
      expect(
        after.find((g: { id: number }) => g.id === vacation.id),
      ).toBeUndefined();
    });
  });

  // ── COMPUTE SUMMARY ──

  describe("computeSummary", () => {
    it("returns goals and apiBalances", async () => {
      const summary = await caller.brokerage.computeSummary();
      expect(summary).toHaveProperty("goals");
      expect(summary).toHaveProperty("apiBalances");
      expect(Array.isArray(summary.goals)).toBe(true);
      expect(Array.isArray(summary.apiBalances)).toBe(true);
    });

    it("goals have numeric targetAmount", async () => {
      const summary = await caller.brokerage.computeSummary();
      for (const g of summary.goals) {
        expect(typeof g.targetAmount).toBe("number");
      }
    });

    it("apiBalances is empty when no budget API is configured", async () => {
      const summary = await caller.brokerage.computeSummary();
      expect(summary.apiBalances).toEqual([]);
    });
  });

  // Two brokerage accounts share one account type; each budget link must
  // name the tracked account it funds, so a page never shows the other
  // account's link.
  it("budget links carry the tracked account they fund", async () => {
    const ctx = await createTestCaller();
    try {
      const { db } = ctx;
      const person = db
        .insert(sqliteSchema.people)
        .values({ name: "Pat", dateOfBirth: "1990-01-01" })
        .returning()
        .get().id;
      const retirementBrokerage = seedPerformanceAccount(db, {
        accountLabel: "Retirement Brokerage",
        accountType: "brokerage",
        parentCategory: "Retirement",
      });
      const longTerm = seedPerformanceAccount(db, {
        accountLabel: "Long Term Brokerage",
        accountType: "brokerage",
        parentCategory: "Portfolio",
      });
      const contrib = (performanceAccountId: number) =>
        db
          .insert(sqliteSchema.contributionAccounts)
          .values({
            personId: person,
            accountType: "brokerage",
            taxTreatment: "after_tax",
            employerMatchType: "none",
            performanceAccountId,
          })
          .returning()
          .get().id;
      const budget = await seedBudgetProfile(db);
      seedBudgetItem(db, budget, {
        subcategory: "R Brokerage",
        contributionAccountId: contrib(retirementBrokerage),
      });
      seedBudgetItem(db, budget, {
        subcategory: "LT Brokerage",
        contributionAccountId: contrib(longTerm),
      });
      const { budgetLinks } = await ctx.caller.brokerage.computeSummary();
      expect(
        budgetLinks.map((l) => [l.performanceAccountId, l.budgetItemName]),
      ).toEqual(
        expect.arrayContaining([
          [retirementBrokerage, "R Brokerage"],
          [longTerm, "LT Brokerage"],
        ]),
      );
    } finally {
      ctx.cleanup();
    }
  });
});

describe("brokerage.setContributionIncrease", () => {
  /** The yearly rise the projection reads from the stored settings. */
  const storedRamp = (db: Awaited<ReturnType<typeof createTestCaller>>["db"]) =>
    growthSettings(
      new Map(
        db
          .select()
          .from(sqliteSchema.appSettings)
          .all()
          .map((r) => [r.key, r.value]),
      ),
      { annualInflation: "0.03" },
    ).brokerageContributionRamp;

  it("saves the annual increase for a viewer with Brokerage access only, and the projection reads it", async () => {
    const ctx = await createTestCaller(
      createViewerSessionWithPermissions(["brokerage"]),
    );
    try {
      await ctx.caller.brokerage.setContributionIncrease({ amount: 250 });
      expect(storedRamp(ctx.db)).toBe(250);
      await ctx.caller.brokerage.setContributionIncrease({ amount: 0 });
      expect(storedRamp(ctx.db)).toBe(0);
    } finally {
      ctx.cleanup();
    }
  });

  it("refuses a viewer without Brokerage access, and a negative increase", async () => {
    const other = await createTestCaller(
      createViewerSessionWithPermissions(["budget"]),
    );
    const own = await createTestCaller(
      createViewerSessionWithPermissions(["brokerage"]),
    );
    try {
      await expect(
        other.caller.brokerage.setContributionIncrease({ amount: 250 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        own.caller.brokerage.setContributionIncrease({ amount: -10 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(storedRamp(own.db)).toBe(0);
    } finally {
      other.cleanup();
      own.cleanup();
    }
  });

  it("is the one save: the generic setting write refuses the key, even for an admin", async () => {
    const ctx = await createSettingsCaller();
    try {
      await expect(
        ctx.caller.settings.appSettings.upsert({
          key: "brokerage_contribution_increase",
          value: "abc",
        }),
      ).rejects.toThrow(/on Brokerage/);
      expect(storedRamp(ctx.db)).toBe(0);
    } finally {
      ctx.cleanup();
    }
  });
});
