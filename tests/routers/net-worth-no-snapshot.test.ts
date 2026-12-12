/**
 * With no portfolio snapshot yet there is no row for today: Net Worth's
 * figures are absent (null), never $0, while the FI target, which needs no
 * snapshot, is still today's Budget over the withdrawal rate. Advice keeps
 * the same target. Invented household and amounts.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { present } from "../fixtures/answer-key";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { milestonesRouter } from "@/server/routers/milestones";
import { netWorthRouter } from "@/server/routers/net-worth";
import {
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
  TEST_NOW,
} from "./setup";

const createTestCaller = createTestCallerFor({
  netWorth: netWorthRouter,
  milestones: milestonesRouter,
});

describe("Net Worth with no portfolio snapshot yet", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    await seedPerson(ctx.db, "Alex", "1985-04-10");
    const budget = await seedBudgetProfile(ctx.db);
    seedBudgetItem(ctx.db, budget, { amounts: [3000] });
    clearSharedBuilds();
  });

  afterAll(() => ctx.cleanup());

  it("has no row for today, so today's figures are absent", async () => {
    const history = await ctx.caller.netWorth.listHistory({});
    expect(history.years.some((y) => y.isCurrent)).toBe(false);
    const summary = await ctx.caller.netWorth.computeSummary();
    expect(summary.result).toBeNull();
    expect(summary.warnings).toEqual([]);
  });

  it("still computes the FI target from today's Budget", async () => {
    const summary = await ctx.caller.netWorth.computeSummary();
    expect(summary.fiTarget).toBeGreaterThan(0);
    expect(summary.fiRate).toBeGreaterThan(0);
    // With no rows at all, Advice reads the same target from the basis.
    const inputs = await ctx.caller.milestones.computeInputs({});
    expect(inputs.years).toEqual([]);
    expect(inputs.fiTarget).toBeCloseTo(present(summary.fiTarget), 2);
  });

  it("Advice reads the same FI target from a finalized year, not $0", async () => {
    ctx.db
      .insert(schema.netWorthAnnual)
      .values({
        yearEndDate: `${TEST_NOW.getFullYear() - 1}-12-31`,
        portfolioTotal: "80000",
        cash: "5000",
        houseValue: "0",
        otherAssets: "0",
        mortgageBalance: "0",
        otherLiabilities: "0",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    clearSharedBuilds();
    const summary = await ctx.caller.netWorth.computeSummary();
    expect(summary.result).toBeNull();
    const inputs = await ctx.caller.milestones.computeInputs({});
    expect(inputs.fiTarget).toBeCloseTo(present(summary.fiTarget), 2);
  });

  it("has today's row once a snapshot exists", async () => {
    const account = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, "2026-02-01", [
      { performanceAccountId: account, amount: "90000" },
    ]);
    clearSharedBuilds();
    const summary = await ctx.caller.netWorth.computeSummary();
    expect(summary.result).not.toBeNull();
    expect(summary.result!.fiProgress).toBeGreaterThan(0);
    // The row's target and the summary's are one figure.
    const detailed = await ctx.caller.netWorth.computeDetailedHistory({});
    const today = detailed.years.find((row) => row.isCurrent);
    expect(today?.fiTarget).toBeCloseTo(present(summary.fiTarget), 2);
  });
});
