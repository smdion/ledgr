/**
 * Comparing net worth at two dates (netWorth.computeComparison) with a budget
 * app, on an invented household: a past date's cash and debts come from the
 * app's stored transactions, on the snapshot's own day. Both budget apps.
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
import type { BudgetAccount } from "@/lib/budget-api/types";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({ netWorth: netWorthRouter });
const today = calendarDateOf(TEST_NOW);
const lastYear = TEST_NOW.getFullYear() - 1;

const account = (id: string, type: BudgetAccount["type"], balance: number) => ({
  id,
  name: id,
  type,
  onBudget: true,
  closed: false,
  balance,
  clearedBalance: balance,
});

const entry = (accountId: string, date: string, amount: number) => ({
  id: `${accountId}-${date}`,
  accountId,
  accountName: accountId,
  date,
  amount,
  payeeName: null,
  categoryId: null,
  categoryName: null,
  memo: null,
  cleared: true,
  approved: true,
  deleted: false,
});

const accounts = [
  account("checking", "checking", 30_000),
  account("card", "creditCard", -800),
  account("car-loan", "tracking", 0),
];
// $20,000 of cash went into investments in March, and $5,000 paid the car loan off in April.
const transactions = [
  entry("checking", `${lastYear}-01-02`, 100),
  entry("checking", `${lastYear}-03-10`, -20_000),
  entry("checking", `${lastYear}-04-01`, -5_000),
  entry("car-loan", `${lastYear}-04-01`, 5_000),
  entry("card", `${lastYear}-09-01`, -300),
];

describe.each(["ynab", "actual"] as const)("with %s", (service) => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    ctx.db
      .insert(schema.appSettings)
      .values({ key: "active_budget_api", value: service })
      .run();
    ctx.db
      .insert(schema.budgetApiCache)
      .values([
        { service, cacheKey: "accounts", data: accounts, fetchedAt: TEST_NOW },
        {
          service,
          cacheKey: "transactions",
          data: transactions,
          fetchedAt: TEST_NOW,
        },
      ])
      .run();
    const loan = ctx.db
      .insert(schema.debts)
      .values({
        name: "Car loan",
        kind: "auto_loan",
        balance: "5000",
        balanceAsOf: `${lastYear}-01-01`,
        apiBalance: "0",
      })
      .returning({ id: schema.debts.id })
      .get();
    const pull = (localId: string, remoteAccountId: string) => ({
      localId,
      localName: localId,
      remoteAccountId,
      syncDirection: "pull" as const,
    });
    ctx.db
      .insert(schema.apiConnections)
      .values({
        service,
        config: {} as never,
        accountMappings: [
          pull("cash", "checking"),
          pull("creditCard", "card"),
          { ...pull(`debt:${loan.id}`, "car-loan"), debtId: loan.id },
        ],
      })
      .run();
    ctx.db
      .insert(schema.netWorthAnnual)
      .values({
        yearEndDate: `${lastYear - 1}-12-31`,
        cash: "54900",
        houseValue: "0",
        otherAssets: "0",
        otherLiabilities: "5500",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    const performanceAccountId = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, `${lastYear}-02-15`, [
      { performanceAccountId, amount: "200000" },
    ]);
    seedSnapshot(ctx.db, `${lastYear}-06-28`, [
      { performanceAccountId, amount: "220000" },
    ]);
  });

  afterAll(() => ctx.cleanup());

  it("money moved from cash into investments, and a debt paid from cash, count once", async () => {
    const { from, to, absoluteChange } =
      await ctx.caller.netWorth.computeComparison({
        dateFrom: `${lastYear}-02-15`,
        dateTo: `${lastYear}-06-30`,
      });
    expect(from).toMatchObject({
      cash: 55_000,
      otherLiabilities: 5_500,
      netWorth: 249_500,
      daysDiffer: false,
    });
    // The snapshot's day, two days before the date asked for.
    expect(to).toMatchObject({
      cash: 30_000,
      otherLiabilities: 500,
      netWorth: 249_500,
      balancesFrom: {
        from: "budgetApp",
        day: `${lastYear}-06-28`,
        year: lastYear - 1,
        yearEndParts: [],
      },
      daysDiffer: false,
    });
    expect(absoluteChange).toBe(0);
  });

  it("a year-end's own day keeps its recorded row, and today stays live beside an older snapshot", async () => {
    const { from, to } = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${lastYear - 1}-12-31`,
    });
    expect(from).toMatchObject({
      cash: 54_900,
      balancesFrom: { from: "yearEnd", year: lastYear - 1 },
      daysDiffer: true,
    });
    expect(to).toMatchObject({
      date: today,
      cash: 30_000,
      otherLiabilities: 800,
      balancesFrom: { from: "today" },
      daysDiffer: true,
    });
  });

  it("a loan with no link keeps the year-end's cash with the year-end's debt", async () => {
    const unlinked = ctx.db
      .insert(schema.debts)
      .values({
        name: "Family loan",
        kind: "personal_loan",
        balance: "2000",
        balanceAsOf: today,
      })
      .returning({ id: schema.debts.id })
      .get();
    const { to } = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${lastYear}-02-15`,
      dateTo: `${lastYear}-06-30`,
    });
    expect(to).toMatchObject({
      cash: 54_900,
      otherLiabilities: 5_500,
      balancesFrom: { from: "yearEnd", year: lastYear - 1 },
      daysDiffer: true,
    });
    expect(unlinked.id).toBeGreaterThan(0);
  });
});
