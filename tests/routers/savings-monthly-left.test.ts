/**
 * savings.computeMonthlyLeft: what the active budget leaves a month before savings goals, the
 * figure the Savings page works out from its own two queries. Invented people and amounts.
 */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import {
  computeMaxMonthlyFunding,
  deriveBudgetMonthlyTotal,
  type CapacityPerson,
} from "@/lib/pure/savings/savings-capacity";
import {
  seedAppSetting,
  seedBudgetItem,
  seedJob,
  seedStandardDataset,
} from "./setup";
import { createTestCaller } from "./setup-app";

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

/** The Savings page's amount left, from the queries it sends at the active column. */
async function pageLeft({ caller }: Ctx, selectedColumn = 0) {
  const pay = await caller.paycheck.computeSummary();
  const budget = await caller.budget.computeActiveSummary({ selectedColumn });
  const spending = deriveBudgetMonthlyTotal(budget);
  return spending === null
    ? null
    : computeMaxMonthlyFunding(pay.people as CapacityPerson[], spending);
}

/** One earner and a budget of $2,000 and $3,000 a month in two columns. */
async function household(
  opts: { columnMonths?: number[]; activeColumn?: number; spouse?: true } = {},
) {
  const ctx = await createTestCaller();
  const { profileId, jobId } = seedStandardDataset(ctx.db);
  ctx.db.delete(sqliteSchema.budgetItems).run();
  ctx.db
    .update(sqliteSchema.budgetProfiles)
    .set({
      columnLabels: ["Lean", "Usual"],
      columnMonths: opts.columnMonths ?? null,
    })
    .where(eq(sqliteSchema.budgetProfiles.id, profileId))
    .run();
  seedBudgetItem(ctx.db, profileId, { amounts: [2000, 3000] });
  if (opts.activeColumn !== undefined)
    seedAppSetting(ctx.db, SK_BUDGET_ACTIVE_COLUMN, opts.activeColumn);
  if (opts.spouse) {
    const { id } = ctx.db
      .insert(sqliteSchema.people)
      .values({ name: "Sam", dateOfBirth: "1991-04-10", isPrimaryUser: false })
      .returning({ id: sqliteSchema.people.id })
      .get();
    seedJob(ctx.db, id, { annualSalary: "60000" });
  }
  return { ctx, profileId, jobId };
}

/** Runs `check` on a household, then removes it. */
async function on(
  opts: Parameters<typeof household>[0],
  check: (h: Awaited<ReturnType<typeof household>>) => Promise<void>,
) {
  const h = await household(opts);
  try {
    await check(h);
  } finally {
    h.ctx.cleanup();
  }
}

describe("savings.computeMonthlyLeft", () => {
  it.each([
    ["one earner", {}, 0],
    ["two earners", { spouse: true }, 0],
    ["the second column active", { activeColumn: 1 }, 1],
    ["month weights", { columnMonths: [4, 8] }, 0],
    [
      "month weights, second column",
      { columnMonths: [4, 8], activeColumn: 1 },
      1,
    ],
  ] as const)("is the Savings page's figure: %s", (_, opts, column) =>
    on({ ...opts } as Parameters<typeof household>[0], async ({ ctx }) => {
      const left = await ctx.caller.savings.computeMonthlyLeft();
      expect(left).not.toBeNull();
      expect(left).toBeCloseTo((await pageLeft(ctx, column))!, 8);
    }),
  );

  it("follows the active column, and blends the columns with month weights", async () => {
    const leftWith = async (opts: Parameters<typeof household>[0]) => {
      let left: number | null = null;
      await on(opts, async ({ ctx }) => {
        left = await ctx.caller.savings.computeMonthlyLeft();
      });
      return left!;
    };
    const first = await leftWith({});
    expect(first - (await leftWith({ activeColumn: 1 }))).toBeCloseTo(1000, 8);
    // 4 months at $2,000 and 8 at $3,000: $2,666.67 a month, $666.67 over the first column.
    const weighted = await leftWith({ columnMonths: [4, 8] });
    expect(first - weighted).toBeCloseTo(2000 / 3, 8);
  });

  it("is below zero when the budget is over the take-home pay", () =>
    on({}, async ({ ctx, profileId }) => {
      const before = (await ctx.caller.savings.computeMonthlyLeft())!;
      seedBudgetItem(ctx.db, profileId, {
        subcategory: "Boat",
        amounts: [before + 300, 0],
      });
      expect(await ctx.caller.savings.computeMonthlyLeft()).toBeCloseTo(
        -300,
        6,
      );
    }));

  it("is null with no budget profile", () =>
    on({}, async ({ ctx }) => {
      ctx.db.delete(sqliteSchema.savingsGoalProfileAllocations).run();
      ctx.db.delete(sqliteSchema.budgetItems).run();
      ctx.db.delete(sqliteSchema.budgetProfiles).run();
      expect(await ctx.caller.savings.computeMonthlyLeft()).toBeNull();
    }));

  it("is null with no paycheck: the only job ended", () =>
    on({}, async ({ ctx, jobId }) => {
      ctx.db
        .update(sqliteSchema.jobs)
        .set({ endDate: "2021-01-31" })
        .where(eq(sqliteSchema.jobs.id, jobId))
        .run();
      expect(await ctx.caller.savings.computeMonthlyLeft()).toBeNull();
      expect(await pageLeft(ctx)).toBeNull();
    }));
});
