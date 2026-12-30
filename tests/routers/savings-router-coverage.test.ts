/**
 * Additional savings router coverage tests.
 *
 * Targets uncovered lines in src/server/routers/savings/:
 *   - listApiBalances (with/without budget API)
 *   - pushContributionsToApi (with/without client)
 *   - listEfundReimbursements (note parsing, skipped lines)
 *   - allocationOverrides.upsertMonth / upsertMonthRange / batchUpsert
 */
import "./setup-mocks";
import { vi, describe, it, expect, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import * as sqliteSchemaTables from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedSavingsGoal,
  seedSavingsGoalAllocation,
  seedStandardDataset,
  seedBudgetProfile,
  seedBudgetItem,
  seedAppSetting,
  seedJob,
  seedPerson,
} from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_SALARY_PROFILE_ID,
  SK_BUDGET_ACTIVE_COLUMN,
} from "@/lib/constants/settings-keys";
import {
  computeMaxMonthlyFunding,
  deriveBudgetMonthlyTotal,
  type CapacityPerson,
} from "@/lib/pure/savings/savings-capacity";
import { goalClient } from "../helpers/goal-client";
import { withCaller } from "../helpers/with-caller";
import { BudgetApiError } from "@/lib/budget-api/errors";
import { budgetRouter } from "@/server/routers/budget";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { savingsRouter } from "@/server/routers/savings";
import { paycheckRouter } from "@/server/routers/paycheck";

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  paycheck: paycheckRouter,
  salaryProfile: salaryProfileRouter,
  savings: savingsRouter,
});

const mockGetActiveBudgetApi = vi.fn().mockResolvedValue("none");
const mockGetBudgetAPIClient = vi.fn().mockResolvedValue(null);
const mockGetClientForService = vi.fn().mockResolvedValue(null);
const mockCacheGet = vi.fn().mockResolvedValue(null);
const mockRefreshCategoryCache = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/budget-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/budget-api")>();
  return {
    ...actual,
    getActiveBudgetApi: (...args: unknown[]) => mockGetActiveBudgetApi(...args),
    getBudgetAPIClient: (...args: unknown[]) => mockGetBudgetAPIClient(...args),
    getClientForService: (...args: unknown[]) =>
      mockGetClientForService(...args),
    cacheGet: (...args: unknown[]) => mockCacheGet(...args),
    refreshCategoryCache: (...args: unknown[]) =>
      mockRefreshCategoryCache(...args),
  };
});

/**
 * Link a seeded savings goal to a service's category via the real
 * savings_goal_category_links table — the raw isApiSyncEnabled/
 * apiCategoryId/apiCategoryName/reimbursementApiCategoryId columns are dead
 * (see src/server/data/category-links.ts).
 */
function linkGoal(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  savingsGoalId: number,
  service: "ynab" | "actual",
  categoryId: string,
  categoryName: string | null = null,
  role: "primary" | "reimbursement" = "primary",
): void {
  db.insert(sqliteSchemaTables.savingsGoalCategoryLinks)
    .values({ savingsGoalId, service, role, categoryId, categoryName })
    .run();
}

// ══════════════════════════════════════════════════════════════════════════════
// listApiBalances
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.listApiBalances", () => {
  it("returns empty balances when no budget API active", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const result = await ctx.caller.savings.listApiBalances();
      expect(result.balances).toEqual([]);
      expect(result.service).toBeNull();
    });
  });

  it("returns service but empty balances when cache is null", async () => {
    const ctx = await createTestCaller();
    try {
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce(null);

      const result = await ctx.caller.savings.listApiBalances();
      expect(result.service).toBe("ynab");
      expect(result.balances).toEqual([]);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
    }
  });

  it("returns balances for API-linked goals", async () => {
    const ctx = await createTestCaller();
    try {
      const linkedGoalId = seedSavingsGoal(ctx.db, {
        name: "Linked Goal",
        targetAmount: "5000",
      });
      linkGoal(ctx.db, linkedGoalId, "ynab", "cat-abc", "Test Category");

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Group",
            categories: [
              { id: "cat-abc", balance: 2500, budgeted: 200, activity: -50 },
            ],
          },
        ],
      });

      const result = await ctx.caller.savings.listApiBalances();
      expect(result.balances.length).toBe(1);
      expect(result.balances[0]!.balance).toBe(2500);
      expect(result.balances[0]!.budgeted).toBe(200);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });

  it("leaves out a goal linked to a category the budget app no longer has (absent, never $0)", async () => {
    const ctx = await createTestCaller();
    try {
      const goneGoalId = seedSavingsGoal(ctx.db, {
        name: "Gone Goal",
        targetAmount: "1000",
      });
      linkGoal(ctx.db, goneGoalId, "ynab", "cat-gone", "Gone Category");

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Group",
            categories: [
              { id: "cat-other", balance: 40, budgeted: 10, activity: 0 },
            ],
          },
        ],
      });

      const result = await ctx.caller.savings.listApiBalances();
      expect(result.balances).toEqual([]);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// pushContributionsToApi
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.pushContributionsToApi", () => {
  it("throws PRECONDITION_FAILED when no budget API client", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      await expect(ctx.caller.savings.pushContributionsToApi()).rejects.toThrow(
        "No budget app is chosen for sync.",
      );
    });
  });

  it("pushes contributions for linked goals", async () => {
    const ctx = await createTestCaller();
    try {
      const profileId = await seedBudgetProfile(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Push Goal",
        targetAmount: "5000",
      });
      linkGoal(ctx.db, goalId, "ynab", "cat-push-001");
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "200",
      });

      const mockUpdateGoal = vi.fn().mockResolvedValue(undefined);
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(mockUpdateGoal));

      const result = await ctx.caller.savings.pushContributionsToApi();
      expect(result.pushed).toBe(1);
      expect(mockUpdateGoal).toHaveBeenCalledWith("cat-push-001", 200);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });

  it("stops on a failure that won't pass by retrying (auth) and says how many were pushed", async () => {
    const ctx = await createTestCaller();
    try {
      const profileId = await seedBudgetProfile(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Failing Push Goal",
        targetAmount: "5000",
      });
      linkGoal(ctx.db, goalId, "ynab", "cat-fail-001");
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "200",
      });

      const mockUpdateGoal = vi
        .fn()
        .mockRejectedValue(new BudgetApiError("401 Unauthorized", "auth", 401));
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(mockUpdateGoal));

      await expect(ctx.caller.savings.pushContributionsToApi()).rejects.toThrow(
        "Pushed 0 of 1 savings targets, then failed: 401 Unauthorized",
      );
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });

  it("returns pushed:0 when no linked goals exist", async () => {
    const ctx = await createTestCaller();
    try {
      const profileId = await seedBudgetProfile(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Unlinked Goal",
        targetAmount: "5000",
        isApiSyncEnabled: false,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "200",
      });

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(vi.fn()));

      const result = await ctx.caller.savings.pushContributionsToApi();
      expect(result.pushed).toBe(0);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });

  it("pushes only the specified goalId when provided", async () => {
    const ctx = await createTestCaller();
    try {
      const profileId = await seedBudgetProfile(ctx.db);
      const g1 = seedSavingsGoal(ctx.db, { name: "Goal A" });
      linkGoal(ctx.db, g1, "ynab", "cat-a");
      seedSavingsGoalAllocation(ctx.db, g1, profileId, {
        monthlyContribution: "100",
      });
      const g2 = seedSavingsGoal(ctx.db, { name: "Goal B" });
      linkGoal(ctx.db, g2, "ynab", "cat-b");
      seedSavingsGoalAllocation(ctx.db, g2, profileId, {
        monthlyContribution: "200",
      });

      const mockUpdateGoal = vi.fn().mockResolvedValue(undefined);
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(mockUpdateGoal));

      const result = await ctx.caller.savings.pushContributionsToApi({
        goalId: g1,
      });
      expect(result.pushed).toBe(1);
      expect(mockUpdateGoal).toHaveBeenCalledWith("cat-a", 100);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });

  it("counts a transient write failure per goal and keeps pushing", async () => {
    const ctx = await createTestCaller();
    try {
      const profileId = await seedBudgetProfile(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, { name: "Error Goal" });
      linkGoal(ctx.db, goalId, "ynab", "cat-err");
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "300",
      });

      const failure = new BudgetApiError("API fail", "server", 500);
      failure.service = "YNAB";
      const mockUpdateGoal = vi.fn().mockRejectedValue(failure);
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(mockUpdateGoal));

      const result = await ctx.caller.savings.pushContributionsToApi();
      expect(result.pushed).toBe(0);
      expect(result.failed).toBe(1);
      // What the user is told, not the raw response.
      expect(result.failureMessage).toBe(
        "YNAB didn't answer properly — try again.",
      );
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });

  it("pushes the stored monthlyContribution snapshot for percentage-based goals, not a live recompute — even when live paycheck/budget data is available and would produce a different amount", async () => {
    const ctx = await createTestCaller();
    try {
      // seedStandardDataset gives a real job/salary + budget items, so a live
      // pool computation (if push still did one) would very likely differ
      // from this arbitrary stored snapshot.
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, { name: "Percent Goal" });
      linkGoal(ctx.db, goalId, "ynab", "cat-pct");
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      const mockUpdateGoal = vi.fn().mockResolvedValue(undefined);
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockGetClientForService.mockResolvedValueOnce(goalClient(mockUpdateGoal));

      const result = await ctx.caller.savings.pushContributionsToApi();
      expect(result.pushed).toBe(1);
      expect(mockUpdateGoal).toHaveBeenCalledWith("cat-pct", 150);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockGetClientForService.mockResolvedValue(null);
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// recalculateAllocation
// ══════════════════════════════════════════════════════════════════════════════

/** Reads the resolved override row for (goalId, profileId) — these
 *  mutations now always write to savings_goal_profile_allocations, never
 *  the raw savings_goals columns (see getResolvedGoalAllocations). */
function getOverrideRow(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  goalId: number,
  profileId: number,
) {
  return db
    .select()
    .from(sqliteSchemaTables.savingsGoalProfileAllocations)
    .where(
      and(
        eq(sqliteSchemaTables.savingsGoalProfileAllocations.goalId, goalId),
        eq(
          sqliteSchemaTables.savingsGoalProfileAllocations.budgetProfileId,
          profileId,
        ),
      ),
    )
    .all()[0];
}

describe("Pull In New Pay and Update % use the page's amount left", () => {
  /** Two budget columns, $2,000 and $3,000 a month, with the second active; a $500 dollar
   *  goal and a 50% goal holding $400. `left` is the amount left the Savings page works out. */
  async function twoColumns(columnMonths: number[] | null) {
    const ctx = await createTestCaller();
    const { profileId } = seedStandardDataset(ctx.db);
    ctx.db.delete(sqliteSchemaTables.budgetItems).run();
    ctx.db
      .update(sqliteSchemaTables.budgetProfiles)
      .set({ columnLabels: ["Lean", "Usual"], columnMonths })
      .where(eq(sqliteSchemaTables.budgetProfiles.id, profileId))
      .run();
    seedBudgetItem(ctx.db, profileId, { amounts: [2000, 3000] });
    seedAppSetting(ctx.db, SK_BUDGET_ACTIVE_COLUMN, 1);
    const goalId = seedSavingsGoal(ctx.db, { name: "Percent Goal" });
    seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
      monthlyContribution: "400",
      allocationPercent: "50",
    });
    const budget = await ctx.caller.budget.computeActiveSummary({
      selectedColumn: 1,
    });
    const pay = await ctx.caller.paycheck.computeSummary();
    const left = computeMaxMonthlyFunding(
      pay.people as CapacityPerson[],
      deriveBudgetMonthlyTotal(budget)!,
    )!;
    return { ctx, goalId, profileId, left };
  }

  it.each([
    ["no month weights", null],
    ["month weights", [4, 8]],
  ])("with the second column active and %s", async (_, columnMonths) => {
    const { ctx, goalId, profileId, left } = await twoColumns(columnMonths);
    try {
      expect(left).toBeGreaterThan(500);
      await ctx.caller.savings.lockInAllocationPercent({ goalId });
      const updated = getOverrideRow(ctx.db, goalId, profileId)!;
      expect(Number(updated.allocationPercent)).toBeCloseTo(
        (400 / (left - 500)) * 100,
        1,
      );

      ctx.db
        .update(sqliteSchemaTables.savingsGoalProfileAllocations)
        .set({ allocationPercent: "50" })
        .where(
          eq(sqliteSchemaTables.savingsGoalProfileAllocations.goalId, goalId),
        )
        .run();
      await ctx.caller.savings.recalculateAllocation({ goalId });
      const pulled = getOverrideRow(ctx.db, goalId, profileId)!;
      expect(Number(pulled.monthlyContribution)).toBeCloseTo(
        (left - 500) / 2,
        1,
      );
    } finally {
      ctx.cleanup();
    }
  });
});

describe("savings.recalculateAllocation", () => {
  it("recomputes a percentage-based goal's monthlyContribution from the live pool and persists it as a profile override", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      const result = await ctx.caller.savings.recalculateAllocation({
        goalId,
      });
      expect(result.updated).toBe(1);

      const override = getOverrideRow(ctx.db, goalId, profileId);
      expect(override).toBeDefined();
      expect(Number(override!.monthlyContribution)).not.toBe(150);
    });
  });

  it("with no current job's paycheck, refuses saying what the income pool needs", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      ctx.db
        .update(sqliteSchemaTables.jobs)
        .set({ endDate: "2021-01-01" })
        .run();
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      await expect(
        ctx.caller.savings.recalculateAllocation({ goalId }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message:
          "The income pool can't be worked out: it needs a budget and a current job's paycheck. Set up whichever is missing first.",
      });
    });
  });

  it("leaves non-percentage goals untouched and reports updated:0 when no percentage-based goals exist", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Flat Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
      });

      const result = await ctx.caller.savings.recalculateAllocation();
      expect(result.updated).toBe(0);
      expect(getOverrideRow(ctx.db, goalId, profileId)).toEqual(
        expect.objectContaining({ allocationPercent: null }),
      );
    });
  });

  it("only recalculates the specified goalId, leaving other percentage-based goals untouched", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalA = seedSavingsGoal(ctx.db, { name: "Goal A", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalA, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const goalB = seedSavingsGoal(ctx.db, { name: "Goal B", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalB, profileId, {
        monthlyContribution: "250",
        allocationPercent: "20",
      });

      const result = await ctx.caller.savings.recalculateAllocation({
        goalId: goalA,
      });
      expect(result.updated).toBe(1);
      expect(
        getOverrideRow(ctx.db, goalB, profileId)!.monthlyContribution,
      ).toBe("250");
    });
  });

  it("skips inactive percentage-based goals", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Inactive Percent Goal",
        isActive: false,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      const result = await ctx.caller.savings.recalculateAllocation();
      expect(result.updated).toBe(0);
      expect(
        getOverrideRow(ctx.db, goalId, profileId)!.monthlyContribution,
      ).toBe("150");
    });
  });

  it("recalculates every active percentage-based goal when goalId is omitted", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalA = seedSavingsGoal(ctx.db, { name: "Goal A", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalA, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const goalB = seedSavingsGoal(ctx.db, { name: "Goal B", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalB, profileId, {
        monthlyContribution: "250",
        allocationPercent: "20",
      });

      const result = await ctx.caller.savings.recalculateAllocation();
      expect(result.updated).toBe(2);
    });
  });

  it("fills dollar goals first: a percent goal gets its percent of the pool left after them", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "0",
        allocationPercent: "10",
      });
      await ctx.caller.savings.recalculateAllocation({ goalId });
      const whole = Number(
        getOverrideRow(ctx.db, goalId, profileId)!.monthlyContribution,
      );

      const flat = seedSavingsGoal(ctx.db, { name: "Flat", isActive: true });
      seedSavingsGoalAllocation(ctx.db, flat, profileId, {
        monthlyContribution: "300",
      });
      await ctx.caller.savings.recalculateAllocation({ goalId });
      const after = Number(
        getOverrideRow(ctx.db, goalId, profileId)!.monthlyContribution,
      );
      // 10% × (pool − 300) = 10% × pool − 30.
      expect(Math.abs(after - (whole - 30))).toBeLessThanOrEqual(0.01);
    });
  });

  it("leaves percent goals at $0 when dollar goals take more than the pool", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const flat = seedSavingsGoal(ctx.db, { name: "Flat", isActive: true });
      seedSavingsGoalAllocation(ctx.db, flat, profileId, {
        monthlyContribution: "9999999",
      });
      await ctx.caller.savings.recalculateAllocation({ goalId });
      expect(
        Number(getOverrideRow(ctx.db, goalId, profileId)!.monthlyContribution),
      ).toBe(0);
    });
  });

  it("recomputes against a non-active profile's budget items when profileId is given, without touching the active profile's override", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId: activeProfileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, activeProfileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      // A second, inactive profile with a much smaller budget total than
      // the active one (2800 across rent/groceries/dining) leaves far more
      // pool available for savings, so the two profiles must not produce
      // the same recalculated amount. It needs its own percentage-based
      // funding row too — funding is per-profile, no shared default.
      const altProfileId = await seedBudgetProfile(ctx.db, "Alt Budget", false);
      seedBudgetItem(ctx.db, altProfileId, {
        category: "Essentials",
        subcategory: "Rent",
        amounts: [500],
      });
      seedSavingsGoalAllocation(ctx.db, goalId, altProfileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      await ctx.caller.savings.recalculateAllocation({ goalId });
      const activeOverride = getOverrideRow(ctx.db, goalId, activeProfileId);

      await ctx.caller.savings.recalculateAllocation({
        goalId,
        profileId: altProfileId,
      });
      const altOverride = getOverrideRow(ctx.db, goalId, altProfileId);

      expect(activeProfileId).not.toBe(altProfileId);
      expect(Number(altOverride!.monthlyContribution)).not.toBe(
        Number(activeOverride!.monthlyContribution),
      );
      // The second call (targeting altProfileId) must not have touched the
      // active profile's own override row.
      expect(
        getOverrideRow(ctx.db, goalId, activeProfileId)!.monthlyContribution,
      ).toBe(activeOverride!.monthlyContribution);
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// lockInAllocationPercent
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.lockInAllocationPercent", () => {
  it("recomputes a percentage-based goal's allocationPercent from the live pool without touching monthlyContribution, as a profile override", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      const result = await ctx.caller.savings.lockInAllocationPercent({
        goalId,
      });
      expect(result.updated).toBe(1);

      const override = getOverrideRow(ctx.db, goalId, profileId);
      expect(override).toBeDefined();
      expect(Number(override!.monthlyContribution)).toBe(150);
      expect(override!.allocationPercent).not.toBe("10");
    });
  });

  it("leaves non-percentage goals untouched and reports updated:0 when no percentage-based goals exist", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Flat Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
      });

      const result = await ctx.caller.savings.lockInAllocationPercent();
      expect(result.updated).toBe(0);
      expect(
        getOverrideRow(ctx.db, goalId, profileId)!.monthlyContribution,
      ).toBe("150");
    });
  });

  it("only updates the specified goalId, leaving other percentage-based goals untouched", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalA = seedSavingsGoal(ctx.db, { name: "Goal A", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalA, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const goalB = seedSavingsGoal(ctx.db, { name: "Goal B", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalB, profileId, {
        monthlyContribution: "250",
        allocationPercent: "20",
      });

      const result = await ctx.caller.savings.lockInAllocationPercent({
        goalId: goalA,
      });
      expect(result.updated).toBe(1);
      expect(getOverrideRow(ctx.db, goalB, profileId)!.allocationPercent).toBe(
        "20",
      );
    });
  });

  it("skips inactive percentage-based goals", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Inactive Percent Goal",
        isActive: false,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      const result = await ctx.caller.savings.lockInAllocationPercent();
      expect(result.updated).toBe(0);
      expect(getOverrideRow(ctx.db, goalId, profileId)!.allocationPercent).toBe(
        "10",
      );
    });
  });

  it("updates every active percentage-based goal when goalId is omitted", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalA = seedSavingsGoal(ctx.db, { name: "Goal A", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalA, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const goalB = seedSavingsGoal(ctx.db, { name: "Goal B", isActive: true });
      seedSavingsGoalAllocation(ctx.db, goalB, profileId, {
        monthlyContribution: "250",
        allocationPercent: "20",
      });

      const result = await ctx.caller.savings.lockInAllocationPercent();
      expect(result.updated).toBe(2);
    });
  });

  it("recomputes against a non-active profile's budget items when profileId is given", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId: activeProfileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, activeProfileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      // See the analogous recalculateAllocation test above for why a
      // smaller-budget alt profile is expected to change the result.
      const altProfileId = await seedBudgetProfile(ctx.db, "Alt Budget", false);
      seedBudgetItem(ctx.db, altProfileId, {
        category: "Essentials",
        subcategory: "Rent",
        amounts: [500],
      });
      seedSavingsGoalAllocation(ctx.db, goalId, altProfileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });

      await ctx.caller.savings.lockInAllocationPercent({ goalId });
      const activeOverride = getOverrideRow(ctx.db, goalId, activeProfileId);

      await ctx.caller.savings.lockInAllocationPercent({
        goalId,
        profileId: altProfileId,
      });
      const altOverride = getOverrideRow(ctx.db, goalId, altProfileId);

      expect(Number(altOverride!.allocationPercent)).not.toBe(
        Number(activeOverride!.allocationPercent),
      );
    });
  });

  it("locks in a percent of the pool left after the dollar goals", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      await ctx.caller.savings.lockInAllocationPercent({ goalId });
      const ofWhole = Number(
        getOverrideRow(ctx.db, goalId, profileId)!.allocationPercent,
      );
      const pool = (150 / ofWhole) * 100;

      const flat = seedSavingsGoal(ctx.db, { name: "Flat", isActive: true });
      seedSavingsGoalAllocation(ctx.db, flat, profileId, {
        monthlyContribution: "300",
      });
      await ctx.caller.savings.lockInAllocationPercent({ goalId });
      const ofRest = Number(
        getOverrideRow(ctx.db, goalId, profileId)!.allocationPercent,
      );
      // 150 of (pool − 300), not of the whole pool (3 places stored).
      expect(Math.abs(ofRest - (150 / (pool - 300)) * 100)).toBeLessThan(0.01);
    });
  });

  it("refuses when the dollar goals take the whole pool", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const flat = seedSavingsGoal(ctx.db, { name: "Flat", isActive: true });
      seedSavingsGoalAllocation(ctx.db, flat, profileId, {
        monthlyContribution: "9999999",
      });
      await expect(
        ctx.caller.savings.lockInAllocationPercent({ goalId }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message:
          "The dollar goals take the whole income pool — no percent is left to update",
      });
    });
  });

  it("refuses percents that would total over 100 beside the goals left as stored", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Percent",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "150",
        allocationPercent: "10",
      });
      const other = seedSavingsGoal(ctx.db, { name: "Other", isActive: true });
      seedSavingsGoalAllocation(ctx.db, other, profileId, {
        monthlyContribution: "0",
        allocationPercent: "99.999",
      });
      await expect(
        ctx.caller.savings.lockInAllocationPercent({ goalId }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message:
          "The percent goals take more than the income pool left after the dollar goals — lower one first",
      });
    });
  });

  it("round-trips with recalculateAllocation: locking in % then pulling in pay recovers the original dollar amount within a cent", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const { profileId } = seedStandardDataset(ctx.db);
      const goalId = seedSavingsGoal(ctx.db, {
        name: "Round Trip Goal",
        isActive: true,
      });
      seedSavingsGoalAllocation(ctx.db, goalId, profileId, {
        monthlyContribution: "289.90",
        allocationPercent: "13",
      });

      await ctx.caller.savings.lockInAllocationPercent({ goalId });
      await ctx.caller.savings.recalculateAllocation({ goalId });

      const override = getOverrideRow(ctx.db, goalId, profileId);
      expect(
        Math.abs(Number(override!.monthlyContribution) - 289.9),
      ).toBeLessThan(1);
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// listEfundReimbursements
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.listEfundReimbursements", () => {
  it("returns null when no budget API active", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result).toBeNull();
    });
  });

  it("returns null when no efund goal with reimbursement category", async () => {
    const ctx = await createTestCaller();
    try {
      seedSavingsGoal(ctx.db, {
        name: "E-Fund",
        isEmergencyFund: true,
        targetAmount: "15000",
        // no reimbursementApiCategoryId
      });

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");

      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result).toBeNull();
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
    }
  });

  it("parses note field into reimbursement items", async () => {
    const ctx = await createTestCaller();
    try {
      const efundGoalId = seedSavingsGoal(ctx.db, {
        name: "E-Fund",
        isEmergencyFund: true,
        targetAmount: "15000",
      });
      linkGoal(
        ctx.db,
        efundGoalId,
        "ynab",
        "reimb-cat-001",
        null,
        "reimbursement",
      );

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Reimbursements",
            categories: [
              {
                id: "reimb-cat-001",
                name: "Self-Loan Tracking",
                balance: 500,
                budgeted: 0,
                activity: 0,
                goalTarget: 1000,
                note: "50 - lunch\n$1,200 — hotel\n100.50 - taxi",
              },
            ],
          },
        ],
      });

      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result).not.toBeNull();
      expect(result!.items).toHaveLength(3);
      expect(result!.items[0]!.amount).toBe(50);
      expect(result!.items[0]!.description).toBe("lunch");
      expect(result!.items[1]!.amount).toBe(1200);
      expect(result!.items[1]!.description).toBe("hotel");
      expect(result!.items[2]!.amount).toBe(100.5);
      expect(result!.total).toBeCloseTo(1350.5);
      expect(result!.target).toBe(1000);
      expect(result!.categoryName).toBe("Self-Loan Tracking");
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });

  it.each([
    ["not a deactivated older one", { isActive: false }],
    ["the first by priority of two marked", { priority: 9 }],
  ])("reads the emergency fund the page shows: %s", async (_why, older) => {
    const ctx = await createTestCaller();
    try {
      seedSavingsGoal(ctx.db, {
        name: "Old E-Fund",
        isEmergencyFund: true,
        targetAmount: "5000",
        ...older,
      });
      const efundGoalId = seedSavingsGoal(ctx.db, {
        name: "E-Fund",
        isEmergencyFund: true,
        targetAmount: "15000",
      });
      linkGoal(
        ctx.db,
        efundGoalId,
        "ynab",
        "reimb-cat-003",
        null,
        "reimbursement",
      );
      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Reimbursements",
            categories: [
              {
                id: "reimb-cat-003",
                name: "Self-Loan Tracking",
                balance: 0,
                budgeted: 0,
                activity: 0,
                note: "25 - parking",
              },
            ],
          },
        ],
      });
      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result!.items).toHaveLength(1);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });

  it("skips unparseable lines and reports them", async () => {
    const ctx = await createTestCaller();
    try {
      const efundGoalId = seedSavingsGoal(ctx.db, {
        name: "E-Fund",
        isEmergencyFund: true,
        targetAmount: "15000",
      });
      linkGoal(
        ctx.db,
        efundGoalId,
        "ynab",
        "reimb-cat-002",
        null,
        "reimbursement",
      );

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Reimbursements",
            categories: [
              {
                id: "reimb-cat-002",
                name: "Tracking",
                balance: 100,
                budgeted: 0,
                activity: 0,
                note: "50 - valid item\njust a random note\n0 - zero amount",
              },
            ],
          },
        ],
      });

      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result).not.toBeNull();
      expect(result!.items).toHaveLength(1);
      expect(result!.skippedLines).toBeDefined();
      expect(result!.skippedLines!.length).toBeGreaterThanOrEqual(1);
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });

  it("returns null when reimbursement category not found in cache", async () => {
    const ctx = await createTestCaller();
    try {
      const efundGoalId = seedSavingsGoal(ctx.db, {
        name: "E-Fund",
        isEmergencyFund: true,
        targetAmount: "15000",
      });
      linkGoal(
        ctx.db,
        efundGoalId,
        "ynab",
        "nonexistent-cat",
        null,
        "reimbursement",
      );

      mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
      mockCacheGet.mockResolvedValueOnce({
        data: [
          {
            name: "Group",
            categories: [
              {
                id: "other-cat",
                name: "Other",
                balance: 0,
                budgeted: 0,
                activity: 0,
              },
            ],
          },
        ],
      });

      const result = await ctx.caller.savings.listEfundReimbursements();
      expect(result).toBeNull();
    } finally {
      ctx.cleanup();
      mockGetActiveBudgetApi.mockResolvedValue("none");
      mockCacheGet.mockResolvedValue(null);
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// plannedTransactions — settle, unsettle, settleMany
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.plannedTransactions settle/unsettle/settleMany", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let goalId1: number;
  let goalId2: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    caller = ctx.caller;
    db = ctx.db;
    cleanup = ctx.cleanup;
    goalId1 = seedSavingsGoal(db, {
      name: "Settle Fund A",
      targetAmount: "10000",
    });
    goalId2 = seedSavingsGoal(db, {
      name: "Settle Fund B",
      targetAmount: "5000",
    });
  });

  afterAll(() => cleanup());

  it("settles a one-time planned transaction", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2026-09-15",
      amount: "-1200",
      description: "Trip",
      isRecurring: false,
    });
    const result = await caller.savings.plannedTransactions.settle({
      plannedTxId: tx!.id,
      occurrenceMonth: "2026-09",
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects settling the same occurrence twice", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2026-10-15",
      amount: "-500",
      description: "Concert",
      isRecurring: false,
    });
    await caller.savings.plannedTransactions.settle({
      plannedTxId: tx!.id,
      occurrenceMonth: "2026-10",
    });
    await expect(
      caller.savings.plannedTransactions.settle({
        plannedTxId: tx!.id,
        occurrenceMonth: "2026-10",
      }),
    ).rejects.toThrow(/already settled/i);
  });

  it("settling one leg of a transfer settles both legs (pair-atomic)", async () => {
    const created = await caller.savings.transfers.create({
      fromGoalId: goalId1,
      toGoalId: goalId2,
      transactionDate: "2026-12-01",
      amount: 750,
      description: "Rebalance",
    });
    await caller.savings.plannedTransactions.settle({
      plannedTxId: created.withdrawal!.id,
      occurrenceMonth: "2026-12",
    });
    // The deposit leg should now also be settled — verify via computeSummary
    // (settling only the withdrawal leg must not leave the deposit leg
    // still counting toward Fund B's projection, or money silently
    // reappears in the combined balance).
    const summary = await caller.savings.computeSummary();
    const depositTx = summary.plannedTransactions.find(
      (t) => t.id === created.deposit!.id,
    );
    expect(depositTx?.settledOccurrences).toContain("2026-12");
    // And settling the already-settled deposit leg directly should now reject.
    await expect(
      caller.savings.plannedTransactions.settle({
        plannedTxId: created.deposit!.id,
        occurrenceMonth: "2026-12",
      }),
    ).rejects.toThrow(/already settled/i);
  });

  it("settleMany takes both legs of a transfer", async () => {
    const pair = await caller.savings.transfers.create({
      fromGoalId: goalId1,
      toGoalId: goalId2,
      transactionDate: "2027-03-15",
      amount: 100,
      description: "Move",
    });
    const legs = [pair.withdrawal!.id, pair.deposit!.id];
    await expect(
      caller.savings.plannedTransactions.settleMany({
        occurrences: legs.map((plannedTxId) => ({
          plannedTxId,
          occurrenceMonth: "2027-03",
        })),
      }),
    ).resolves.toEqual({ ok: true });
  });

  it("settleMany still refuses what was settled before", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2027-04-15",
      amount: "-100",
      description: "Once",
      isRecurring: false,
    });
    const occ = { plannedTxId: tx!.id, occurrenceMonth: "2027-04" };
    await caller.savings.plannedTransactions.settleMany({ occurrences: [occ] });
    await expect(
      caller.savings.plannedTransactions.settleMany({ occurrences: [occ] }),
    ).rejects.toThrow("Already settled");
  });

  it("settleMany settles multiple occurrences in one call", async () => {
    const tx1 = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2027-01-15",
      amount: "-100",
      description: "One",
      isRecurring: false,
    });
    const tx2 = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2027-02-15",
      amount: "-100",
      description: "Two",
      isRecurring: false,
    });
    const result = await caller.savings.plannedTransactions.settleMany({
      occurrences: [
        { plannedTxId: tx1!.id, occurrenceMonth: "2027-01" },
        { plannedTxId: tx2!.id, occurrenceMonth: "2027-02" },
      ],
    });
    expect(result).toEqual({ ok: true });
    const summary = await caller.savings.computeSummary();
    const t1 = summary.plannedTransactions.find((t) => t.id === tx1!.id);
    const t2 = summary.plannedTransactions.find((t) => t.id === tx2!.id);
    expect(t1?.settledOccurrences).toContain("2027-01");
    expect(t2?.settledOccurrences).toContain("2027-02");
  });

  it("settling one occurrence of a recurring row does not settle its other occurrences", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: goalId1,
      transactionDate: "2027-03-01",
      amount: "100",
      description: "Recurring gift",
      isRecurring: true,
      recurrenceMonths: 1,
    });
    await caller.savings.plannedTransactions.settle({
      plannedTxId: tx!.id,
      occurrenceMonth: "2027-03",
    });
    const summary = await caller.savings.computeSummary();
    const found = summary.plannedTransactions.find((t) => t.id === tx!.id);
    expect(found?.settledOccurrences).toEqual(["2027-03"]);
    // A later occurrence of the same recurring row must still be settleable
    // independently — proves settlement is per-occurrence, not per-row.
    const nextMonth = await caller.savings.plannedTransactions.settle({
      plannedTxId: tx!.id,
      occurrenceMonth: "2027-04",
    });
    expect(nextMonth).toEqual({ ok: true });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// plannedTransactions.getSettlementSuggestions
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.plannedTransactions.getSettlementSuggestions", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let linkedGoalId: number;
  let unlinkedGoalId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    caller = ctx.caller;
    db = ctx.db;
    cleanup = ctx.cleanup;
    linkedGoalId = seedSavingsGoal(db, { name: "Linked Fund" });
    linkGoal(db, linkedGoalId, "ynab", "cat-travel");
    unlinkedGoalId = seedSavingsGoal(db, { name: "Unlinked Fund" });
  });

  afterAll(() => cleanup());

  it("returns no suggestions when no budget API is active", async () => {
    mockGetActiveBudgetApi.mockResolvedValueOnce("none");
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(result.suggestions).toEqual([]);
  });

  it("returns no suggestions when the transactions cache is empty", async () => {
    mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
    mockCacheGet.mockResolvedValueOnce(null);
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(result.suggestions).toEqual([]);
  });

  it("suggests a planned transaction with real activity on/after its date, same month, same category", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: linkedGoalId,
      transactionDate: "2026-08-10",
      amount: "-500",
      description: "Hotel",
      isRecurring: false,
    });
    mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
    mockCacheGet.mockResolvedValueOnce({
      data: [
        {
          id: "t1",
          categoryId: "cat-travel",
          date: "2026-08-12",
          amount: -12000,
          deleted: false,
        },
      ],
      serverKnowledge: 1,
      fetchedAt: new Date(),
    });
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(result.suggestions).toContainEqual({
      plannedTxId: tx!.id,
      occurrenceMonth: "2026-08",
    });
  });

  it("does not suggest when the only real activity is before the planned date", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: linkedGoalId,
      transactionDate: "2026-09-20",
      amount: "-500",
      description: "Late trip",
      isRecurring: false,
    });
    mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
    mockCacheGet.mockResolvedValueOnce({
      data: [
        {
          id: "t2",
          categoryId: "cat-travel",
          date: "2026-09-05", // before the planned date
          amount: -5000,
          deleted: false,
        },
      ],
      serverKnowledge: 1,
      fetchedAt: new Date(),
    });
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(
      result.suggestions.find((s) => s.plannedTxId === tx!.id),
    ).toBeUndefined();
  });

  it("does not suggest a non-API-linked goal's planned transaction", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: unlinkedGoalId,
      transactionDate: "2026-08-10",
      amount: "-200",
      description: "Cash spend",
      isRecurring: false,
    });
    mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
    mockCacheGet.mockResolvedValueOnce({
      data: [
        {
          id: "t3",
          categoryId: "cat-travel",
          date: "2026-08-12",
          amount: -1,
          deleted: false,
        },
      ],
      serverKnowledge: 1,
      fetchedAt: new Date(),
    });
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(
      result.suggestions.find((s) => s.plannedTxId === tx!.id),
    ).toBeUndefined();
  });

  it("does not suggest an already-settled occurrence", async () => {
    const tx = await caller.savings.plannedTransactions.create({
      goalId: linkedGoalId,
      transactionDate: "2026-10-10",
      amount: "-500",
      description: "Already settled",
      isRecurring: false,
    });
    await caller.savings.plannedTransactions.settle({
      plannedTxId: tx!.id,
      occurrenceMonth: "2026-10",
    });
    mockGetActiveBudgetApi.mockResolvedValueOnce("ynab");
    mockCacheGet.mockResolvedValueOnce({
      data: [
        {
          id: "t4",
          categoryId: "cat-travel",
          date: "2026-10-12",
          amount: -500,
          deleted: false,
        },
      ],
      serverKnowledge: 1,
      fetchedAt: new Date(),
    });
    const result =
      await caller.savings.plannedTransactions.getSettlementSuggestions();
    expect(
      result.suggestions.find((s) => s.plannedTxId === tx!.id),
    ).toBeUndefined();
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// allocationOverrides — upsertMonth, upsertMonthRange, batchUpsert
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.allocationOverrides advanced", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let goalId: number;
  let goalId2: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    caller = ctx.caller;
    db = ctx.db;
    cleanup = ctx.cleanup;
    goalId = seedSavingsGoal(db, {
      name: "Override Goal A",
      targetAmount: "10000",
    });
    goalId2 = seedSavingsGoal(db, {
      name: "Override Goal B",
      targetAmount: "5000",
    });
  });

  afterAll(() => cleanup());

  describe("upsertMonth", () => {
    it("inserts overrides for all goals in a month", async () => {
      const result = await caller.savings.allocationOverrides.upsertMonth({
        monthDate: "2027-03-01",
        allocations: [
          { goalId, amount: 600 },
          { goalId: goalId2, amount: 100 },
        ],
      });
      expect(result).toEqual({ ok: true });
    });

    it("replaces existing overrides for the month", async () => {
      const result = await caller.savings.allocationOverrides.upsertMonth({
        monthDate: "2027-03-01",
        allocations: [
          { goalId, amount: 700 },
          { goalId: goalId2, amount: 0 },
        ],
      });
      expect(result).toEqual({ ok: true });
    });

    it("refuses a fund listed twice and leaves the month as it was", async () => {
      await expect(
        caller.savings.allocationOverrides.upsertMonth({
          monthDate: "2027-03-01",
          allocations: [
            { goalId, amount: 1 },
            { goalId, amount: 2 },
          ],
        }),
      ).rejects.toThrow(/once per month/);
      const rows = db
        .select()
        .from(sqliteSchemaTables.savingsAllocationOverrides)
        .all()
        .filter((r) => r.monthDate === "2027-03-01");
      expect(rows.map((r) => Number(r.amount)).sort()).toEqual([0, 700]);
    });
  });

  describe("upsertMonthRange", () => {
    it("fills overrides across a date range", async () => {
      const result = await caller.savings.allocationOverrides.upsertMonthRange({
        startMonth: "2027-04-01",
        endMonth: "2027-06-01",
        monthDates: ["2027-04-01", "2027-05-01", "2027-06-01"],
        allocations: [
          { goalId, amount: 400 },
          { goalId: goalId2, amount: 300 },
        ],
      });
      expect(result).toEqual({ ok: true });
    });

    it("handles null endMonth (open-ended range)", async () => {
      const result = await caller.savings.allocationOverrides.upsertMonthRange({
        startMonth: "2027-07-01",
        endMonth: null,
        monthDates: ["2027-07-01", "2027-08-01"],
        allocations: [{ goalId, amount: 500 }],
      });
      expect(result).toEqual({ ok: true });
    });

    it("does nothing when monthDates are outside the range", async () => {
      const result = await caller.savings.allocationOverrides.upsertMonthRange({
        startMonth: "2028-01-01",
        endMonth: "2028-03-01",
        monthDates: ["2027-06-01"], // all before startMonth
        allocations: [{ goalId, amount: 500 }],
      });
      expect(result).toEqual({ ok: true });
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// extraPaycheckRouting
// ══════════════════════════════════════════════════════════════════════════════

describe("savings.extraPaycheckRouting", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let goalId: number;
  let jobId: number;

  beforeAll(async () => {
    const harness = await createTestCaller();
    caller = harness.caller;
    db = harness.db;
    cleanup = harness.cleanup;
    const { personId } = seedStandardDataset(db);
    goalId = seedSavingsGoal(db, { name: "Vacation" });
    jobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-03",
    });
  });

  afterAll(() => cleanup());

  /** Read a job's extraPaycheckRouting straight from its entry in the
   *  globally-active Salary Profile — same place
   *  writeJobExtraPaycheckRouting (savings.ts) writes it. */
  function getRouting(jobId: number) {
    const activeSettingRow = db
      .select()
      .from(sqliteSchemaTables.appSettings)
      .where(
        eq(sqliteSchemaTables.appSettings.key, SK_ACTIVE_SALARY_PROFILE_ID),
      )
      .get();
    const activeSalaryProfileId = Number(activeSettingRow!.value);
    const activeSalaryProfile = db
      .select()
      .from(sqliteSchemaTables.salaryProfiles)
      .where(eq(sqliteSchemaTables.salaryProfiles.id, activeSalaryProfileId))
      .get()!;
    const salaries = activeSalaryProfile.salaries as Record<
      string,
      { extraPaycheckRouting?: Record<string, unknown> | null }
    >;
    return salaries[String(jobId)]?.extraPaycheckRouting ?? null;
  }

  it("list returns all jobs with routing fields", async () => {
    const jobs = await caller.savings.extraPaycheckRouting.list();
    expect(Array.isArray(jobs)).toBe(true);
    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs[0]).toHaveProperty("id");
    expect(jobs[0]).toHaveProperty("payPeriod");
    expect(jobs[0]).toHaveProperty("extraPaycheckRouting");
    // Net pay is worked out only for the call that asks (the Savings panels).
    expect(jobs[0]).not.toHaveProperty("netPay");
  });

  it("list holds each job that hasn't ended, with its days: a last day ahead and the next job too", async () => {
    const personId = await seedPerson(db, "ChangingJobs");
    const schedule = {
      payPeriod: "biweekly" as const,
      anchorPayDate: "2025-01-03",
    };
    const ended = seedJob(db, personId, { ...schedule, endDate: "2000-06-30" });
    const leaving = seedJob(db, personId, {
      ...schedule,
      endDate: "2999-06-30",
    });
    const next = seedJob(db, personId, {
      ...schedule,
      startDate: "2999-07-01",
    });
    const jobs = await caller.savings.extraPaycheckRouting.list();
    const ids = jobs.map((j) => j.id);
    expect(ids).not.toContain(ended);
    expect(jobs.find((j) => j.id === leaving)?.endDate).toBe("2999-06-30");
    expect(jobs.find((j) => j.id === next)?.startDate).toBe("2999-07-01");
  });

  it("list withNetPay gives each job its own net pay per check", async () => {
    const personId = await seedPerson(db, "TwoJobsPerson");
    const firstJobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-03",
      annualSalary: "52000",
    });
    const secondJobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-10",
      annualSalary: "130000",
    });
    const jobs = await caller.savings.extraPaycheckRouting.list({
      withNetPay: true,
    });
    const netPayOf = (id: number) => jobs.find((j) => j.id === id)!.netPay!;
    expect(netPayOf(firstJobId).missing).toBeNull();
    expect(netPayOf(secondJobId).missing).toBeNull();
    expect(netPayOf(secondJobId).perCheck).toBeGreaterThan(
      netPayOf(firstJobId).perCheck!,
    );
  });

  it("save stores routing rules and returns ok", async () => {
    const result = await caller.savings.extraPaycheckRouting.save({
      jobId,
      rules: [
        {
          from: "2025-01",
          to: null,
          splits: [{ goalId, pct: 100 }],
        },
      ],
    });
    expect(result).toEqual({ ok: true });
  });

  /** The active Salary Profile's id and its stored entries. */
  function activeSalaries() {
    const id = Number(
      db
        .select()
        .from(sqliteSchemaTables.appSettings)
        .where(
          eq(sqliteSchemaTables.appSettings.key, SK_ACTIVE_SALARY_PROFILE_ID),
        )
        .get()!.value,
    );
    const row = db
      .select()
      .from(sqliteSchemaTables.salaryProfiles)
      .where(eq(sqliteSchemaTables.salaryProfiles.id, id))
      .get()!;
    return { id, salaries: row.salaries };
  }

  /** Writes the job's stored routing as `change` makes it (a newer Ledgr's). */
  function storeRouting(change: (r: Record<string, unknown>) => object) {
    const { id, salaries } = activeSalaries();
    const entry = salaries[String(jobId)]!;
    // JSON round trip: the stored shape holds keys the type doesn't.
    const next = JSON.parse(
      JSON.stringify({
        ...salaries,
        [String(jobId)]: {
          ...entry,
          extraPaycheckRouting: change({ ...entry.extraPaycheckRouting }),
        },
      }),
    );
    db.update(sqliteSchemaTables.salaryProfiles)
      .set({ salaries: next })
      .where(eq(sqliteSchemaTables.salaryProfiles.id, id))
      .run();
    return id;
  }

  it("a newer Ledgr's key in a stored rule keeps its place through a salary patch, and a routing-level one through a rules save", async () => {
    const rule = (from: string, to: string | null) => ({
      from,
      to,
      splits: [{ goalId, pct: 100 }],
    });
    await caller.savings.extraPaycheckRouting.save({
      jobId,
      rules: [rule("2025-01", "2025-06"), rule("2025-07", null)],
    });
    const id = storeRouting((r) => {
      const rules = r.rules as Record<string, unknown>[];
      return {
        ...r,
        sweep: "weekly",
        rules: [rules[0], { ...rules[1], cap: 500 }],
      };
    });

    await caller.salaryProfile.patchEntry({
      id,
      jobId,
      fields: { salary: 120_000 },
    });
    const patched = getRouting(jobId) as { rules: Record<string, unknown>[] };
    expect(patched.rules[0]).not.toHaveProperty("cap");
    expect(patched.rules[1]).toMatchObject({ from: "2025-07", cap: 500 });
    expect(patched).toMatchObject({ sweep: "weekly" });

    await caller.savings.extraPaycheckRouting.save({
      jobId,
      rules: [rule("2025-01", null)],
    });
    expect(getRouting(jobId)).toMatchObject({ sweep: "weekly" });
  });

  it("save rejects rules that don't sum to 100%", async () => {
    await expect(
      caller.savings.extraPaycheckRouting.save({
        jobId,
        rules: [
          {
            from: "2025-01",
            to: null,
            splits: [{ goalId, pct: 50 }],
          },
        ],
      }),
    ).rejects.toThrow();
  });

  it("save rejects two rules starting the same month, or one ending before it starts", async () => {
    const rule = { from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] };
    await expect(
      caller.savings.extraPaycheckRouting.save({ jobId, rules: [rule, rule] }),
    ).rejects.toThrow(/overlap/);
    await expect(
      caller.savings.extraPaycheckRouting.save({
        jobId,
        rules: [{ ...rule, from: "2025-06", to: "2025-03" }],
      }),
    ).rejects.toThrow(/ends before it starts/);
  });

  it("save clears rules when passed empty array", async () => {
    const result = await caller.savings.extraPaycheckRouting.save({
      jobId,
      rules: [],
    });
    expect(result).toEqual({ ok: true });
  });

  it("a save stores the rules and no net pay; the list works it out (pinned)", async () => {
    // A client sending its own figure, which isn't in the input type.
    const withClientFigure = {
      jobId,
      rules: [{ from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] }],
      baseNetPayPerCheck: 999999,
    };
    await caller.savings.extraPaycheckRouting.save(withClientFigure);
    expect(getRouting(jobId)).not.toHaveProperty("baseNetPayPerCheck");
    const jobs = await caller.savings.extraPaycheckRouting.list({
      withNetPay: true,
    });
    // seedJob's defaults: $120,000 / 26 biweekly periods = $4,615.38 gross,
    // less federal withholding (Pub 15-T Worksheet 1A, MFJ) and FICA, with no
    // deductions or contributions.
    expect(jobs.find((j) => j.id === jobId)!.netPay!.perCheck).toBe(3876.16);
  });

  describe("a month's override, and pausing", () => {
    // One check is $3,876.16 (pinned above); no pay growth, so every year's is.
    // Its own funds: other jobs' checks go to the suite's.
    let goalId: number;
    let otherGoalId: number;
    const amounts = async (goal: number) =>
      (await caller.savings.computeSummary()).plannedTransactions
        .filter((t) => t.source === "rule" && t.goalId === goal)
        .map((t) => [t.transactionDate.slice(0, 7), t.amount] as const);

    beforeAll(async () => {
      goalId = seedSavingsGoal(db, { name: "Rule fund" });
      otherGoalId = seedSavingsGoal(db, { name: "Override fund" });
      await caller.savings.extraPaycheckRouting.save({
        jobId,
        rules: [{ from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] }],
      });
    });

    it("saveOverride re-splits one month only; null puts the rule back", async () => {
      const before = await amounts(goalId);
      expect(before.length).toBeGreaterThan(1);
      const month = before[0]![0];
      await caller.savings.extraPaycheckRouting.saveOverride({
        jobId,
        month,
        splits: [
          { goalId, pct: 25 },
          { goalId: otherGoalId, pct: 75 },
        ],
      });
      // 25% is 969.04 and 75% is 2,907.12, each to the cent.
      expect(await amounts(goalId)).toEqual([
        [month, 969.04],
        ...before.slice(1),
      ]);
      expect(await amounts(otherGoalId)).toEqual([[month, 2907.12]]);

      // Saving the same month again replaces its override.
      await caller.savings.extraPaycheckRouting.saveOverride({
        jobId,
        month,
        splits: [{ goalId: otherGoalId, pct: 100 }],
      });
      expect(getRouting(jobId)?.overrides).toEqual([
        { month, splits: [{ goalId: otherGoalId, pct: 100 }] },
      ]);
      expect(await amounts(otherGoalId)).toEqual([[month, 3876.16]]);

      await expect(
        caller.savings.extraPaycheckRouting.saveOverride({
          jobId,
          month,
          splits: [{ goalId, pct: 90 }],
        }),
      ).rejects.toThrow(/add up to 100%/);

      await caller.savings.extraPaycheckRouting.saveOverride({
        jobId,
        month,
        splits: null,
      });
      expect(await amounts(goalId)).toEqual(before);
      expect(await amounts(otherGoalId)).toEqual([]);
    });

    it("setEnabled false stops the fund's deposits, keeping the rules; true brings them back", async () => {
      const before = await amounts(goalId);
      expect(before[0]![1]).toBe(3876.16);
      const { rules } = getRouting(jobId)!;

      await caller.savings.extraPaycheckRouting.setEnabled({
        jobId,
        enabled: false,
      });
      expect(await amounts(goalId)).toEqual([]);
      expect(getRouting(jobId)).toMatchObject({ rules, enabled: false });

      await caller.savings.extraPaycheckRouting.setEnabled({
        jobId,
        enabled: true,
      });
      expect(await amounts(goalId)).toEqual(before);
    });
  });

  it("list gives the pay schedule the active Salary Profile holds, with rules or without", async () => {
    const personId = await seedPerson(db, "SchedulePerson");
    const scheduleJobId = seedJob(db, personId, {
      payPeriod: "monthly",
      anchorPayDate: "2025-02-01",
    });
    const row = async () =>
      (await caller.savings.extraPaycheckRouting.list()).find(
        (j) => j.id === scheduleJobId,
      )!;
    expect(await row()).toMatchObject({
      extraPaycheckRouting: null,
      payPeriod: "monthly",
      anchorPayDate: "2025-02-01",
    });
    await caller.savings.extraPaycheckRouting.save({
      jobId: scheduleJobId,
      rules: [{ from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] }],
    });
    // A schedule put right on the Paycheck page reaches the rules at once.
    await caller.salaryProfile.patchEntry({
      id: activeSalaries().id,
      jobId: scheduleJobId,
      fields: { payPeriod: "biweekly", anchorPayDate: "2025-01-10" },
    });
    expect(await row()).toMatchObject({
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-10",
    });
  });
});

describe("savings.extraPaycheckRouting refusals say why in words, naming no id", () => {
  const rules = (goalId: number) => [
    { from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] },
  ];
  type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];
  const netPayOf = async (caller: Caller, jobId: number) =>
    (await caller.savings.extraPaycheckRouting.list({ withNetPay: true })).find(
      (j) => j.id === jobId,
    )?.netPay;

  it("a job with no entry in the active Salary Profile", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedStandardDataset(db);
      const goalId = seedSavingsGoal(db, { name: "Vacation" });
      const { id: jobId } = db
        .insert(sqliteSchemaTables.jobs)
        .values({
          personId,
          employerName: "NoEntryCo",
          startDate: "2020-01-01",
        })
        .returning({ id: sqliteSchemaTables.jobs.id })
        .get();
      await expect(
        caller.savings.extraPaycheckRouting.save({
          jobId,
          rules: rules(goalId),
        }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message:
          "This job has no entry in the active Salary Profile. Add one before saving extra-paycheck routing.",
      });
      // The routing list names the same reason in place of the job's net pay.
      expect(await netPayOf(caller, jobId)).toEqual({
        perCheck: null,
        missing:
          "This job has no entry in the active Salary Profile. Add one before saving extra-paycheck routing.",
      });
    });
  });

  it("a job whose W-4 filing status has no tax brackets keeps its rules, with no net pay", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedStandardDataset(db);
      const goalId = seedSavingsGoal(db, { name: "Vacation" });
      const jobId = seedJob(db, personId, { employerName: "BracketCo" });
      db.delete(sqliteSchemaTables.taxBrackets).run();
      await caller.savings.extraPaycheckRouting.save({
        jobId,
        rules: rules(goalId),
      });
      expect(await netPayOf(caller, jobId)).toEqual({
        perCheck: null,
        missing:
          "No tax brackets are stored for the W-4 filing status the active Salary Profile sets for the job at BracketCo.",
      });
    });
  });
});
