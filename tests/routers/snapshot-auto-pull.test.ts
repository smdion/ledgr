/**
 * Saving a snapshot with a budget app connected. This year's takes the app's
 * balances and sends its own; an earlier year's does neither, since the app
 * only knows today's.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  seedPerformanceAccount,
} from "./setup";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({
  netWorth: netWorthRouter,
});

const app = vi.hoisted(() => ({
  service: "actual",
  direction: "pull",
  pushed: [] as { snapshotDate: string }[],
}));

vi.mock("@/lib/budget-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getActiveBudgetApi: vi.fn(async () => app.service),
  getClientForService: vi.fn(async () => ({})),
  getApiConnection: vi.fn(async () => ({
    accountMappings: [
      {
        localName: "401k",
        remoteAccountId: "remote-401k",
        syncDirection: app.direction,
        performanceAccountId: 1,
      },
    ],
  })),
}));
vi.mock(
  "@/server/services/sync/api-balance-resolution",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getApiAccountBalanceMap: vi.fn(
      async () => new Map([["remote-401k", 15000]]),
    ),
  }),
);
vi.mock("@/server/services/sync/budget-api-push", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  pushSnapshotToBudgetApi: vi.fn(async (input: { snapshotDate: string }) => {
    app.pushed.push({ snapshotDate: input.snapshotDate });
    return { groupsPosted: 1, groupsSkipped: 0, groupsCleaned: 0 };
  }),
}));

/** Saves a $10,000 snapshot on `snapshotDate`; the app says $15,000 today. */
async function save(snapshotDate: string) {
  const ctx = await createTestCaller(adminSession);
  try {
    const id = seedPerformanceAccount(ctx.db, { accountType: "401k" });
    expect(id).toBe(1);
    ctx.db
      .insert(sqliteSchema.accountPerformance)
      .values({
        year: Number(snapshotDate.slice(0, 4)),
        performanceAccountId: id,
        institution: "Fidelity",
        accountLabel: "401k",
        beginningBalance: "0",
        totalContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: "0",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    const result = await ctx.caller.netWorth.portfolioSnapshots.create({
      snapshotDate,
      accounts: [
        {
          institution: "Fidelity",
          taxType: "preTax",
          accountType: "401k",
          amount: "10000",
          ownerPersonId: null,
          performanceAccountId: id,
        },
      ],
    });
    const [row] = ctx.db
      .select()
      .from(sqliteSchema.accountPerformance)
      .where(eq(sqliteSchema.accountPerformance.performanceAccountId, id))
      .all();
    const [held] = ctx.db.select().from(sqliteSchema.portfolioAccounts).all();
    return {
      pull: result.apiPullResult,
      push: result.apiSyncResult,
      ending: Number(row!.endingBalance),
      snapshot: Number(held!.amount),
    };
  } finally {
    ctx.cleanup();
  }
}

describe.each(["ynab", "actual"])("saving a snapshot with %s", (service) => {
  beforeEach(() => {
    app.service = service;
    app.pushed = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("this year's: Performance's ending balance is the pulled figure, not the typed one", async () => {
    app.direction = "pull";
    const saved = await save("2027-01-04");
    expect(saved.pull).toEqual({ pulled: 1 });
    expect(saved).toMatchObject({ ending: 15000, snapshot: 15000 });
  });

  it("this year's: sends its balances", async () => {
    app.direction = "push";
    const saved = await save("2027-01-04");
    expect(saved.push).toMatchObject({ pushed: true, accountsPushed: 1 });
    expect(app.pushed).toEqual([{ snapshotDate: "2027-01-04" }]);
  });

  it("last year's: keeps the typed balance and sends nothing", async () => {
    app.direction = "both";
    const saved = await save("2026-12-31");
    expect(saved).toMatchObject({ ending: 10000, snapshot: 10000 });
    expect(saved.pull).toEqual({ pulled: 0 });
    expect(saved.push).toEqual({ pushed: false, accountsPushed: 0 });
    expect(app.pushed).toEqual([]);
  });

  it("a Dec 31 snapshot saved on Dec 31 still pulls and sends", async () => {
    vi.setSystemTime(new Date("2026-12-31T21:00:00"));
    app.direction = "both";
    const saved = await save("2026-12-31");
    expect(saved).toMatchObject({ ending: 15000, snapshot: 15000 });
    expect(app.pushed).toEqual([{ snapshotDate: "2026-12-31" }]);
  });
});
