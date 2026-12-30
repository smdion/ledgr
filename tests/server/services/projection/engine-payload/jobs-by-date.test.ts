/**
 * The Projection's pay and saving when jobs start, end or overlap: each job pays in the months
 * between its own dates, read against today. Invented household, worked by hand: Alex, no raises,
 * who saves 10% of each job's pay in its 401(k), and the plan's day is January 1, 2026.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  createTestCallerFor,
  seedActiveContributions,
  seedContributionAccount,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerson,
  seedPerformanceAccount,
  seedSnapshot,
} from "../../../../routers/setup";
import { seedGrowthRates } from "../../../../helpers/growth-seed";
import * as schema from "@/lib/db/schema-sqlite";
import { calculateProjection } from "@/lib/pure/engine";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";

const createTestCaller = createTestCallerFor({});
const TODAY = new Date("2026-01-01T12:00:00Z");

type Job = { annualSalary: string; startDate: string; endDate?: string };

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
});
afterAll(() => vi.useRealTimers());

/** Each year's pay and employee saving, from balances of `snapshot`. */
async function plan(jobs: Job[], snapshot = "2026-01-01") {
  const ctx = await createTestCaller();
  try {
    const { db } = ctx;
    const personId = await seedPerson(db, "Alex", "1985-06-15");
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(db, "0", {
      retirementAge: 65,
      endAge: 95,
      socialSecurityPia: "2000",
      ssStartAge: 67,
    });
    seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
    const account = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(db, snapshot, [
      { performanceAccountId: account, amount: "40000", taxType: "preTax" },
    ]);
    for (const job of jobs) {
      const jobId = seedJob(db, personId, { payPeriod: "monthly", ...job });
      seedContributionAccount(db, {
        personId,
        jobId,
        performanceAccountId: account,
      });
    }
    const contributionProfileId = seedActiveContributions(db, "10");
    const data = await fetchRetirementData(ctx.rawDb, {
      contributionProfileId,
    });
    const payload = (await buildEnginePayload(ctx.rawDb, data, {
      asOf: TODAY,
    }))!;
    const { settings, fiRate, distributionTaxRates } = payload;
    const years = calculateProjection({
      ...payload.baseEngineInput,
      decumulationDefaults: buildDecumulationDefaults(
        { ...settings, fiRate },
        { withdrawalTaxPreference: {} },
        distributionTaxRates,
      ),
      accumulationOverrides: [],
      decumulationOverrides: [],
    }).projectionByYear;
    return (year: number) => {
      const row = years.find((y) => y.year === year);
      if (row?.phase !== "accumulation") throw new Error(`${year} not working`);
      return [row.projectedSalary, row.totalEmployee];
    };
  } finally {
    ctx.cleanup();
  }
}

describe("the Projection pays each job between its own dates", () => {
  // 100,000 × 6/12 + 140,000 × 6/12 = 120,000, then the new job's 140,000. Each job is paid on the
  // 1st, and today's check is already in: 5 of the old job's 12 checks and 6 of the new one's carry
  // 10,000 × 5/12 + 14,000 × 6/12 = 11,166.67.
  it("a job change on July 1: 120,000 this year, 140,000 from the next, 10% saved of each", async () => {
    const year = await plan([
      {
        annualSalary: "100000",
        startDate: "2020-01-01",
        endDate: "2026-06-30",
      },
      { annualSalary: "140000", startDate: "2026-07-01" },
    ]);
    expect(year(2026)).toEqual([120_000, 11_166.67]);
    expect(year(2027)).toEqual([140_000, 14_000]);
  });

  it("no job until July 1: 60,000 of pay is 30,000 this year", async () => {
    const year = await plan([
      { annualSalary: "60000", startDate: "2026-07-01" },
    ]);
    expect(year(2026)).toEqual([30_000, 3_000]);
    expect(year(2027)).toEqual([60_000, 6_000]);
  });

  // 90,000 + 30,000, with 11 of 12 checks still to come (12,000 × 11/12); in 2028 the second job's
  // January to March: 97,500.
  it("two jobs at once both count, each to its own end", async () => {
    const year = await plan([
      { annualSalary: "90000", startDate: "2020-01-01" },
      { annualSalary: "30000", startDate: "2022-01-01", endDate: "2028-03-31" },
    ]);
    expect(year(2026)).toEqual([120_000, 11_000]);
    expect(year(2028)).toEqual([97_500, 9_750]);
    expect(year(2029)).toEqual([90_000, 9_000]);
  });

  // Alex is 65 in 2050. The job with no last day ends as 2050 starts; the part-time one pays through
  // 2055, so withdrawals start in 2056.
  it("a part-time job past the retirement age pays to its last day", async () => {
    const year = await plan([
      { annualSalary: "90000", startDate: "2020-01-01" },
      { annualSalary: "30000", startDate: "2050-01-01", endDate: "2055-12-31" },
    ]);
    expect(year(2049)).toEqual([90_000, 9_000]);
    expect(year(2050)).toEqual([30_000, 3_000]);
    expect(year(2055)).toEqual([30_000, 3_000]);
    expect(() => year(2056)).toThrow("2056 not working");
  });

  // Balances of August 1, 2025, read on January 1, 2026: the old job is over and the new one runs.
  it("jobs are read against today, not the balances' day", async () => {
    const year = await plan(
      [
        {
          annualSalary: "80000",
          startDate: "2020-01-01",
          endDate: "2025-10-31",
        },
        { annualSalary: "95000", startDate: "2025-11-01" },
      ],
      "2025-08-01",
    );
    expect(year(2026)).toEqual([95_000, 9_500]);
    expect(year(2027)).toEqual([95_000, 9_500]);
  });
});
