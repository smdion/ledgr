/**
 * An extra paycheck is worked out when it is read: nothing saved goes stale, and a deposit is stored
 * only once someone settles it. Alex is paid every two weeks from Fri 2 Jan 2026, so three checks
 * land in January and July 2026 and, on that calendar, in January 2027.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSavingsGoal,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { computeJobNetPayPerCheck } from "@/server/services/paycheck/job-net-pay";
import { keptExtraPaychecks } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { currentMonthKey } from "@/lib/utils/date-keys";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { savingsRouter } from "@/server/routers/savings";
import { settingsRouter } from "@/server/routers/settings";
import { requireJobNetPay } from "../helpers/require-job-net-pay";

const createTestCaller = createTestCallerFor({
  contributionProfile: contributionProfileRouter,
  salaryProfile: salaryProfileRouter,
  savings: savingsRouter,
  settings: settingsRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const JUNE = new Date(2026, 5, 15, 12);
const perCheck = (contributionValue: string) => ({
  contributionValue,
  contributionMethod: "fixed_per_period" as const,
});

let ctx: Ctx;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: JUNE });
  ctx = await createTestCaller(adminSession);
});
afterEach(() => {
  ctx.cleanup();
  vi.useRealTimers();
});

/** Alex, one job sending every extra paycheck to one fund, and a 401(k) under two Contribution
 *  Profiles. */
async function household(contribution = "200") {
  const personId = await seedPerson(ctx.db, "Alex");
  const jobId = seedJob(ctx.db, personId, { anchorPayDate: "2026-01-02" });
  const accountId = seedContributionAccount(ctx.db, { personId, jobId });
  const [profileId, otherProfileId] = [contribution, "500"].map((value) =>
    seedContributionProfile(ctx.db, {
      name: `At ${value}`,
      contributionActiveFields: {
        contributionAccounts: { [accountId]: perCheck(value) },
        deductions: {},
      },
    }),
  );
  await ctx.caller.contributionProfile.setActive({ id: profileId! });
  const goalId = seedSavingsGoal(ctx.db);
  await ctx.caller.savings.extraPaycheckRouting.save({
    jobId,
    rules: [{ from: "2026-01", to: null, splits: [{ goalId, pct: 100 }] }],
  });
  return {
    personId,
    jobId,
    accountId,
    profileId: profileId!,
    otherProfileId: otherProfileId!,
    goalId,
  };
}

const deposits = async () =>
  (await ctx.caller.savings.computeSummary()).plannedTransactions.filter(
    (t) => t.source === "rule",
  );
const netPay = async (jobId: number) =>
  requireJobNetPay(await computeJobNetPayPerCheck(ctx.rawDb, jobId, new Date()))
    .netPayPerCheck;
const raise = async (jobId: number) => {
  const [active] = await ctx.db.select().from(schema.salaryProfiles).all();
  await ctx.caller.salaryProfile.patchEntry({
    id: active!.id,
    jobId,
    fields: { salary: 180_000 },
  });
};
const storedRows = () =>
  ctx.db.select().from(schema.savingsPlannedTransactions).all();

type Household = Awaited<ReturnType<typeof household>>;
const CHANGES: [string, string, (h: Household) => Promise<unknown>][] = [
  ["a raise", "200", (h) => raise(h.jobId)],
  [
    "a contribution's amount",
    "200",
    (h) =>
      ctx.caller.contributionProfile.setAccountActiveFields({
        profileId: h.profileId,
        accountId: h.accountId,
        fields: perCheck("300"),
      }),
  ],
  [
    "another active Contribution Profile",
    "200",
    (h) => ctx.caller.contributionProfile.setActive({ id: h.otherProfileId }),
  ],
  [
    "a lower contribution limit, for a contribution at it",
    "3000",
    async () => {
      const limits = await ctx.caller.settings.contributionLimits.list();
      const row = limits.find(
        (r) => r.taxYear === 2026 && r.limitType === "401k_employee_limit",
      )!;
      await ctx.caller.settings.contributionLimits.update({
        id: row.id,
        value: String(Number(row.value) - 1000),
        notes: row.notes,
      });
    },
  ],
];

describe("extra paychecks sent to savings", () => {
  it.each(CHANGES)("follow %s at once", async (_name, amount, change) => {
    const h = await household(amount);
    const before = await netPay(h.jobId);
    expect((await deposits())[0]).toMatchObject({
      goalId: h.goalId,
      transactionDate: "2026-07-01",
      amount: before,
      description: "Alex",
    });
    await change(h);
    const now = await netPay(h.jobId);
    expect(now).not.toBe(before);
    expect(new Set((await deposits()).map((t) => t.amount))).toEqual(
      new Set([now]),
    );
    expect(storedRows()).toEqual([]);
  });

  it("follow the money already in a 401(k) that reaches its limit", async () => {
    const { jobId, accountId } = await household("1500");
    const tracked = seedPerformanceAccount(ctx.db, {
      accountLabel: "Alex 401k",
    });
    ctx.db
      .update(schema.contributionAccounts)
      .set({ performanceAccountId: tracked })
      .where(eq(schema.contributionAccounts.id, accountId))
      .run();
    const row = ctx.db
      .insert(schema.accountPerformance)
      .values({
        year: 2026,
        institution: "Fidelity",
        accountLabel: "Alex 401k",
        beginningBalance: "10000",
        totalContributions: "10000",
        employerContributions: "0",
        figuresThrough: "2026-06-15",
        yearlyGainLoss: "0",
        endingBalance: "20000",
        parentCategory: "Retirement",
        performanceAccountId: tracked,
      })
      .returning({ id: schema.accountPerformance.id })
      .get();
    const [before] = await deposits();
    // More is in, so less of the limit is left for the checks to come.
    ctx.db
      .update(schema.accountPerformance)
      .set({ totalContributions: "15000" })
      .where(eq(schema.accountPerformance.id, row.id))
      .run();
    const [now] = await deposits();
    expect(now!.amount).toBeGreaterThan(before!.amount);
    expect(now!.amount).toBe(await netPay(jobId));
  });

  it("count growth from this year, which the new year moves with no write", async () => {
    const { jobId } = await household();
    await ctx.caller.savings.extraPaycheckRouting.saveGrowth({
      jobId,
      yearlyGrowth: { "2027": { type: "dollar", value: 100 } },
    });
    const amountOf = async (month: string) =>
      (await deposits()).find((t) => t.transactionDate === month)?.amount;
    const pay = await netPay(jobId);
    expect(await amountOf("2026-07-01")).toBe(pay);
    expect(await amountOf("2027-01-01")).toBeCloseTo(pay + 100, 2);
    // In 2027 that raise is in today's pay already.
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    expect(await amountOf("2027-01-01")).toBe(await netPay(jobId));
  });

  it("move to December when the check due January 1 was paid early", async () => {
    const { jobId } = await household();
    vi.setSystemTime(new Date(2026, 11, 1, 12));
    expect((await deposits())[0]!.transactionDate).toBe("2027-01-01");
    ctx.db
      .update(schema.jobs)
      .set({ firstCheckEarlyYear: 2027 })
      .where(eq(schema.jobs.id, jobId))
      .run();
    // December 2026 now holds the 4th, the 18th and that check; January the 15th and 29th.
    const months = (await deposits()).map((t) => t.transactionDate);
    expect(months[0]).toBe("2026-12-01");
    expect(months).not.toContain("2027-01-01");
  });

  it("fall only inside each job's own days", async () => {
    const { jobId } = await household();
    ctx.db
      .update(schema.jobs)
      .set({ endDate: "2026-08-15" })
      .where(eq(schema.jobs.id, jobId))
      .run();
    expect((await deposits()).map((t) => t.transactionDate)).toEqual([
      "2026-07-01",
    ]);
  });

  it("are stored when settled, once, at that day's amount", async () => {
    const { jobId, goalId } = await household();
    const [july] = await deposits();
    const settle = () =>
      ctx.caller.savings.plannedTransactions.settle({
        plannedTxId: july!.id,
        occurrenceMonth: "2026-07",
      });
    await settle();
    await raise(jobId);

    const after = await deposits();
    expect(after.filter((t) => t.transactionDate === "2026-07-01")).toEqual([
      expect.objectContaining({
        id: expect.any(Number),
        goalId,
        amount: july!.amount,
        settledOccurrences: ["2026-07"],
      }),
    ]);
    expect(after[1]!.amount).toBe(await netPay(jobId));
    await expect(settle()).rejects.toThrow("Already settled.");
    expect(storedRows()).toHaveLength(1);
    await expect(
      ctx.caller.savings.plannedTransactions.settle({
        plannedTxId: `extra-paycheck:${goalId}:2026-08-01`,
        occurrenceMonth: "2026-08",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("read an earlier version's saved rows only where they are settled", async () => {
    const { goalId } = await household();
    const row = (transactionDate: string) => ({
      goalId,
      transactionDate,
      amount: "1234.56",
      description: "Alex",
      source: "rule",
    });
    const rows = ctx.db
      .insert(schema.savingsPlannedTransactions)
      .values([row("2026-01-01"), row("2026-07-01"), row("2027-01-01")])
      .returning()
      .all();
    ctx.db
      .insert(schema.savingsPlannedTxSettlements)
      .values({ plannedTxId: rows[1]!.id, occurrenceMonth: "2026-07-01" })
      .run();
    const read = await deposits();
    expect(read.filter((t) => t.amount === 1234.56).map((t) => t.id)).toEqual([
      rows[1]!.id,
    ]);
    const months = read.map((t) => t.transactionDate);
    expect(months.slice(0, 2)).toEqual(["2026-07-01", "2027-01-01"]);
    expect(new Set(months).size).toBe(months.length);
  });
});

describe("extra paychecks the budget keeps", () => {
  it("are this month's extra income at today's net pay, and nothing in other months", async () => {
    const { jobId } = await household();
    await ctx.caller.savings.extraPaycheckRouting.setEnabled({
      jobId,
      enabled: false,
    });
    // An earlier version's saved amount: not read.
    ctx.db
      .insert(schema.budgetIncomeAdjustments)
      .values({ jobId, monthDate: "2026-06-01", amount: "999.00" })
      .run();
    // What the What-If tab does with the routing list.
    const thisMonth = async () =>
      keptExtraPaychecks(
        await ctx.caller.savings.extraPaycheckRouting.list(),
        currentMonthKey(new Date()),
      );
    expect(await deposits()).toEqual([]);
    expect(await thisMonth()).toBe(0);
    vi.setSystemTime(new Date(2026, 6, 10, 12));
    expect(await thisMonth()).toBe(await netPay(jobId));
    await raise(jobId);
    expect(await thisMonth()).toBe(await netPay(jobId));
  });
});
