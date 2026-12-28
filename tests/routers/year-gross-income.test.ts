/**
 * This year's gross income counts every job held in the year, between its first and last day, as
 * Paycheck and Taxes do: on Historical, in Net Worth's scores, and in what closing the year
 * records. Worked by hand on invented people. Every job is paid every two weeks from Friday,
 * January 2, 2026: 13 paydays by June 30 (June 19 is the last) and 13 after, 26 in all.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { contributionRate } from "@/lib/pure/net-worth/contribution-rate";
import { historicalRouter } from "@/server/routers/historical";
import { netWorthRouter } from "@/server/routers/net-worth";
import { paycheckRouter } from "@/server/routers/paycheck";
import { performanceRouter } from "@/server/routers/performance";
import {
  adminSession,
  createTestCallerFor,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";

const createTestCaller = createTestCallerFor({
  historical: historicalRouter,
  netWorth: netWorthRouter,
  paycheck: paycheckRouter,
  performance: performanceRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
type Job = NonNullable<Parameters<typeof seedJob>[2]>;

const DECEMBER = new Date(2026, 11, 28, 12);
const JANUARY = new Date(2027, 0, 2, 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: DECEMBER });
});
afterEach(() => {
  vi.useRealTimers();
  clearSharedBuilds();
});

/** Alex, 40, with these jobs, $300,000 in a 401(k) that took $13,000 in 2026, and a 2025 closed on
 *  $110,000 of income. */
async function household<T>(
  jobs: readonly Job[],
  run: (ctx: Ctx, alex: number) => Promise<T>,
): Promise<T> {
  const ctx = await createTestCaller(adminSession);
  try {
    const { db } = ctx;
    const alex = await seedPerson(db, "Alex", "1986-06-15");
    for (const job of jobs)
      seedJob(db, alex, {
        payPeriod: "biweekly",
        anchorPayDate: "2026-01-02",
        w4FilingStatus: "Single",
        ...job,
      });
    const performanceAccountId = seedPerformanceAccount(db);
    seedSnapshot(db, "2026-12-26", [
      { performanceAccountId, amount: "300000" },
    ]);
    db.insert(schema.accountPerformance)
      .values({
        year: 2026,
        performanceAccountId,
        institution: "Fidelity",
        accountLabel: "Fidelity 401k Account",
        beginningBalance: "270000",
        totalContributions: "13000",
        yearlyGainLoss: "17000",
        endingBalance: "300000",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    db.insert(schema.netWorthAnnual)
      .values({
        yearEndDate: "2025-12-31",
        grossIncome: "110000",
        portfolioTotal: "270000",
        cash: "0",
        houseValue: "0",
        otherAssets: "0",
        mortgageBalance: "0",
        otherLiabilities: "0",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    return await run(ctx, alex);
  } finally {
    ctx.cleanup();
  }
}

const rowOf = async ({ caller }: Ctx, year = 2026) => {
  clearSharedBuilds();
  const { history } = await caller.historical.computeSummary();
  return history.find((row) => row.year === year)!;
};
const closeEstimate = async ({ caller }: Ctx) =>
  (await caller.performance.getYearCloseFigures({ year: 2026 })).income
    .estimate;

const OLD_JOB: Job = {
  employerName: "First Co",
  annualSalary: "120000",
  startDate: "2020-01-06",
  endDate: "2026-06-30",
};
const NEW_JOB: Job = {
  employerName: "Second Co",
  annualSalary: "140000",
  startDate: "2026-07-01",
};
const ALL_YEAR: Job = { ...OLD_JOB, endDate: null };
const MARCH_BONUS = {
  bonusPercent: "0.10",
  bonusMonth: 3,
  bonusDayOfMonth: 15,
};

describe("this year's gross income, by the jobs held in it", () => {
  it.each<[string, Job[], number, { salary: number; bonus: number }]>([
    // 120,000 × 13/26 + 140,000 × 13/26.
    [
      "a job change on July 1",
      [OLD_JOB, NEW_JOB],
      130_000,
      { salary: 130_000, bonus: 0 },
    ],
    // Last day June 10: 12 paydays (June 5). First day June 22: 13 (from July 3). 130,000 × 25/26.
    [
      "eleven days between two $130,000 jobs",
      [
        { ...OLD_JOB, annualSalary: "130000", endDate: "2026-06-10" },
        { ...NEW_JOB, annualSalary: "130000", startDate: "2026-06-22" },
      ],
      125_000,
      { salary: 125_000, bonus: 0 },
    ],
    [
      "two jobs at once, all year",
      [
        ALL_YEAR,
        { ...NEW_JOB, annualSalary: "30000", startDate: "2024-03-04" },
      ],
      150_000,
      { salary: 150_000, bonus: 0 },
    ],
    [
      "a job that ended June 30, with none after",
      [OLD_JOB],
      60_000,
      { salary: 60_000, bonus: 0 },
    ],
    [
      "a first job started July 1",
      [NEW_JOB],
      70_000,
      { salary: 70_000, bonus: 0 },
    ],
    [
      "a job to December 31, and one that starts next year",
      [
        { ...ALL_YEAR, endDate: "2026-12-31" },
        { ...NEW_JOB, startDate: "2027-01-04" },
      ],
      120_000,
      { salary: 120_000, bonus: 0 },
    ],
    // The old job paid its 12,000 in March. The new one's March came before it started.
    [
      "a job change, each job with a 10% bonus in March",
      [
        { ...OLD_JOB, ...MARCH_BONUS },
        { ...NEW_JOB, ...MARCH_BONUS },
      ],
      142_000,
      { salary: 130_000, bonus: 12_000 },
    ],
    [
      "one job all year, with a 10% bonus in March",
      [{ ...ALL_YEAR, ...MARCH_BONUS }],
      132_000,
      { salary: 120_000, bonus: 12_000 },
    ],
  ])(
    "%s: Historical, Paycheck and the close agree",
    (_, jobs, gross, { salary, bonus }) =>
      household(jobs, async (ctx) => {
        const row = await rowOf(ctx);
        expect(row.grossIncome).toBeCloseTo(gross, 2);
        expect(row.salaryDetails.Alex!.base).toBeCloseTo(salary, 2);
        expect(row.salaryDetails.Alex!.bonus).toBeCloseTo(bonus, 2);
        const { householdIncome } = await ctx.caller.paycheck.computeSummary();
        expect(householdIncome!.gross).toBeCloseTo(gross, 2);
        expect(await closeEstimate(ctx)).toBeCloseTo(gross, 2);
        // In January, with "today" in the next year, the close offers the same figure.
        vi.setSystemTime(JANUARY);
        expect(await closeEstimate(ctx)).toBeCloseTo(gross, 2);
      }),
  );
});

describe("the job-change household", () => {
  it("Net Worth's scores and lifetime earnings read what was earned", () =>
    household([OLD_JOB, NEW_JOB], async (ctx) => {
      const row = await rowOf(ctx);
      // 110,000 in 2025 + 130,000.
      expect(row.lifetimeEarnings).toBeCloseTo(240_000, 2);
      expect(row.wealthScoreMarket).toBeCloseTo(300_000 / 240_000, 6);
      // Money Guy: 40 × 130,000 ÷ 10 = 520,000 expected.
      expect(row.aawScoreMarket).toBeCloseTo(300_000 / 520_000, 6);
    }));

  it("on December 28 every check is paid, so pay so far is the year's and 13,000 in is 10.0%", () =>
    household([OLD_JOB, NEW_JOB], async (ctx) => {
      const row = await rowOf(ctx);
      expect(row.paySoFar).toBeCloseTo(130_000, 2);
      expect(row.ytdRatio).toBeCloseTo(1, 6);
      expect(contributionRate(row, 13_000)).toBeCloseTo(0.1, 6);
    }));

  it("on September 30 it has paid 60,000 + 7 × 140,000 ÷ 26", () =>
    household([OLD_JOB, NEW_JOB], async (ctx) => {
      vi.setSystemTime(new Date(2026, 8, 30, 12));
      const row = await rowOf(ctx);
      const paid = 60_000 + (7 * 140_000) / 26;
      expect(row.grossIncome).toBeCloseTo(130_000, 2);
      expect(row.paySoFar).toBeCloseTo(paid, 2);
      expect(row.ytdRatio).toBeCloseTo(paid / 130_000, 6);
    }));

  it("a salary typed for the year wins, and its pay so far runs over both jobs", () =>
    household([OLD_JOB, NEW_JOB], async (ctx, alex) => {
      await ctx.caller.historical.upsertSalary({
        personId: alex,
        year: 2026,
        salary: 128_500,
      });
      const row = await rowOf(ctx);
      expect(row.grossIncome).toBe(128_500);
      expect(row.paySoFar).toBeCloseTo(128_500, 2);
      expect(await closeEstimate(ctx)).toBe(128_500);
    }));

  it("typing only a bonus records it beside the salary earned from both jobs", () =>
    household([OLD_JOB, NEW_JOB], async (ctx, alex) => {
      const saved = await ctx.caller.historical.upsertSalary({
        personId: alex,
        year: 2026,
        bonus: 5_000,
      });
      expect([Number(saved.salary), Number(saved.bonus)]).toEqual([
        130_000, 5_000,
      ]);
    }));

  it("closed on January 2, 2027, it records 130,000, which a later change to the jobs leaves alone", () =>
    household([OLD_JOB, NEW_JOB], async (ctx) => {
      vi.setSystemTime(JANUARY);
      expect((await rowOf(ctx)).grossIncome).toBeCloseTo(130_000, 2);
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      const recorded = async () => (await rowOf(ctx)).grossIncome;
      expect(await recorded()).toBe(130_000);
      ctx.db.delete(schema.jobs).run();
      expect(await recorded()).toBe(130_000);
    }));
});

describe("an ended job with no pay on the Salary Profile", () => {
  it("is named, the other job still counts, and the close asks for the total", () =>
    household([NEW_JOB], async (ctx, alex) => {
      ctx.db
        .insert(schema.jobs)
        .values({
          personId: alex,
          employerName: "Quiet Co",
          startDate: "2020-01-06",
          endDate: "2026-06-30",
        })
        .run();
      const summary = await ctx.caller.historical.computeSummary();
      const row = summary.history.find((r) => r.year === 2026)!;
      expect(row.grossIncome).toBeCloseTo(70_000, 2);
      expect(summary.payNotes.join()).toContain("Quiet Co");
      const { income } = await ctx.caller.performance.getYearCloseFigures({
        year: 2026,
      });
      expect(income).toMatchObject({
        estimate: null,
        known: [],
        missing: ["Alex"],
      });
      await expect(
        ctx.caller.historical.upsertSalary({
          personId: alex,
          year: 2026,
          bonus: 5_000,
        }),
      ).rejects.toThrow(/Quiet Co/);
    }));
});
