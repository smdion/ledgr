/**
 * Comparing net worth at two dates (netWorth.computeComparison), on an
 * invented household: a past date reads the last year-end's balances, today
 * reads today's, and a date with no year-end behind it reads none.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
  TEST_NOW,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({ netWorth: netWorthRouter });
const today = calendarDateOf(TEST_NOW);
const year = TEST_NOW.getFullYear();

describe("net worth compared at two dates", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    ctx.db
      .insert(schema.appSettings)
      .values([
        { key: "current_cash", value: 30_000 },
        { key: "current_other_assets", value: 9_000 },
        { key: "current_other_liabilities", value: 4_000 },
      ])
      .run();
    ctx.db
      .insert(schema.netWorthAnnual)
      .values([
        {
          yearEndDate: `${year - 2}-12-31`,
          cash: "10000",
          houseValue: "0",
          otherAssets: "5000",
          otherLiabilities: "2000",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        },
        {
          yearEndDate: `${year - 1}-12-31`,
          cash: "20000",
          houseValue: "0",
          otherAssets: "7000",
          otherLiabilities: "3000",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        },
      ])
      .run();
    const account = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, `${year - 1}-06-01`, [
      { performanceAccountId: account, amount: "100000" },
    ]);
    seedSnapshot(ctx.db, today, [
      { performanceAccountId: account, amount: "120000" },
    ]);
  });

  afterAll(() => ctx.cleanup());

  it("a date between two year-ends reads the earlier one, and today reads today's", async () => {
    const { from, to, absoluteChange } =
      await ctx.caller.netWorth.computeComparison({
        dateFrom: `${year - 1}-06-01`,
        dateTo: today,
      });
    expect(from).toMatchObject({
      cash: 10_000,
      otherAssets: 5_000,
      otherLiabilities: 2_000,
      netWorth: 113_000,
      balancesFrom: { from: "yearEnd", year: year - 2 },
    });
    expect(to).toMatchObject({
      cash: 30_000,
      otherAssets: 9_000,
      otherLiabilities: 4_000,
      netWorth: 155_000,
      balancesFrom: { from: "today" },
    });
    expect(absoluteChange).toBe(42_000);
  });

  it("a date with no earlier year-end is not recorded, never $0 or today's", async () => {
    const result = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${year - 2}-06-01`,
      dateTo: today,
    });
    expect(result.from).toMatchObject({
      homeValue: null,
      cash: null,
      otherAssets: null,
      otherLiabilities: null,
      netWorth: null,
      balancesFrom: null,
    });
    expect(result.absoluteChange).toBeNull();
    expect(result.percentChange).toBeNull();
    expect(result.categories.find((c) => c.label === "Cash")).toMatchObject({
      from: null,
      to: 30_000,
      delta: null,
    });
  });

  it("a year-end's own day shows what the year-end history shows for it", async () => {
    const { from } = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${year - 1}-12-31`,
    });
    const { years } = await ctx.caller.netWorth.listHistory({});
    const row = years.find((y) => y.year === year - 1);
    expect(from.netWorth! - from.portfolioTotal!).toBe(
      row!.netWorth - row!.portfolioTotal,
    );
    expect(from.balancesFrom).toEqual({ from: "yearEnd", year: year - 1 });
  });

  it("with no snapshot at all, investments are not recorded, never $0", async () => {
    const bare = await createTestCaller();
    try {
      const result = await bare.caller.netWorth.computeComparison({
        dateFrom: `${year - 1}-12-31`,
      });
      expect(result.to).toMatchObject({
        portfolioTotal: null,
        cash: 0,
        netWorth: null,
      });
      expect(result.absoluteChange).toBeNull();
    } finally {
      bare.cleanup();
    }
  });

  it("with no end date, compares with the household's today", async () => {
    const { to } = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${year - 1}-12-31`,
    });
    expect(to).toMatchObject({
      date: today,
      cash: 30_000,
      balancesFrom: { from: "today" },
    });
  });
});
