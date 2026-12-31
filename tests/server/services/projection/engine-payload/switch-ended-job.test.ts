/**
 * "Changes by year" to a Contribution Profile leaves out the contributions of a job that ended
 * before the switch year began; every other one counts for its job's checks. Fictional households.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  createTestCallerFor,
  firstRetirementProfileId,
  seedContributionAccount,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerson,
  seedPerformanceAccount,
  seedSnapshot,
} from "../../../../routers/setup";
import * as schema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { sumBy } from "@/lib/utils/math";

const createTestCaller = createTestCallerFor({});

type Job = { startDate: string; endDate?: string; monthly: string[] };

const CURRENT: Job = { startDate: "2025-01-01", monthly: ["500"] };
const ENDED: Job = {
  startDate: "2015-01-01",
  endDate: "2024-12-31",
  monthly: ["400", "100"],
};

/** Each switch's yearly contributions and match, by year: every person holds their jobs' 401(k)s
 *  and a $100-a-month IRA of their own, and each switch is to the same profile. */
async function switched(
  people: Job[][],
  switchYears: number[],
  {
    joint = false,
    ira = true,
    match,
  }: { joint?: boolean; ira?: boolean; match?: string } = {},
) {
  const { db, rawDb, cleanup } = await createTestCaller();
  try {
    const entries: Record<string, Record<string, string>> = {};
    const monthly = (
      account: Parameters<typeof seedContributionAccount>[1],
      contributionValue: string,
    ) => {
      entries[String(seedContributionAccount(db, account))] = {
        contributionValue,
        contributionMethod: "fixed_monthly",
        ...(match && account?.jobId
          ? { employerMatchType: "fixed_annual", employerMatchValue: match }
          : {}),
      };
    };
    const personIds: number[] = [];
    for (const [i, jobs] of people.entries()) {
      const personId = await seedPerson(db, ["Alex", "Sam"][i], "1985-06-15");
      personIds.push(personId);
      for (const { monthly: amounts, ...dates } of jobs) {
        const jobId = seedJob(db, personId, {
          annualSalary: "90000",
          ...dates,
        });
        for (const amount of amounts) monthly({ personId, jobId }, amount);
      }
      if (ira) monthly({ personId, accountType: "ira" }, "100");
    }
    if (joint)
      monthly(
        {
          ownership: "joint",
          accountType: "brokerage",
          parentCategory: "Portfolio",
          taxTreatment: "after_tax",
        },
        "50",
      );
    const personId = personIds[0]!;
    db.insert(schema.retirementSettings)
      .values({
        personId,
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(db, null, {
      retirementAge: 65,
      endAge: 95,
      socialSecurityPia: "2000",
      ssStartAge: 67,
    });
    const contributionProfileId = seedContributionProfile(db, {
      contributionActiveFields: { contributionAccounts: entries },
    });
    for (const projectionYear of switchYears)
      db.insert(schema.retirementSalaryOverrides)
        .values({
          profileId: firstRetirementProfileId(db),
          personId,
          projectionYear,
          overrideSalary: "90000",
          contributionProfileId,
        })
        .run();
    const perf = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(db, "2026-07-15", [
      { performanceAccountId: perf, amount: "40000", taxType: "preTax" },
    ]);
    const data = await fetchRetirementData(rawDb, { contributionProfileId });
    const payload = (await buildEnginePayload(rawDb, data, {
      asOf: new Date(),
    }))!;
    const switches = payload.baseEngineInput.profileSwitches!;
    const byYear = <T>(read: (s: (typeof switches)[number]) => T) =>
      Object.fromEntries(switches.map((s) => [s.year, read(s)]));
    return {
      yearly: byYear((s) => sumBy(s.contributionSpecs, (c) => c.baseAnnual)),
      match: byYear((s) => s.baseYearEmployerMatch["401k"]),
      rate: byYear((s) => s.contributionRate),
    };
  } finally {
    cleanup();
  }
}

describe("buildEnginePayload: a profile switch and a job's end", () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-14T12:00:00Z"));
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it("leaves out a job that ended before the switch year", async () => {
    const { yearly } = await switched([[ENDED, CURRENT]], [2030]);
    expect(yearly).toEqual({ 2030: 7200 });
  });

  it("leaves out that job's employer match too", async () => {
    const { match } = await switched([[ENDED, CURRENT]], [2030], {
      match: "1000",
    });
    expect(match).toEqual({ 2030: 1000 });
  });

  it.each([
    ["a second current job", "2025-03-01", undefined, { 2030: 10800 }],
    [
      "a job that ends after the switch year, from its end",
      "2025-03-01",
      "2032-06-30",
      { 2030: 10800, 2032: 9000, 2033: 7200 },
    ],
    // Its job ends January 1, before that year's first payday. It pays that one day, so the year
    // after is on other pay: a step of its own, with the same contributions.
    [
      "a job that ends in the switch year",
      "2025-03-01",
      "2030-01-01",
      { 2030: 7200, 2031: 7200 },
    ],
    // 7 of 26 two-week checks from October 1: $3,600 × 7 / 26.
    [
      "a job that starts later, from its start",
      "2032-10-01",
      undefined,
      { 2030: 7200, 2032: 8169.23, 2033: 10800 },
    ],
  ])("counts %s for its checks", async (_, startDate, endDate, expected) => {
    const other = { startDate, endDate, monthly: ["300"] };
    const { yearly } = await switched([[CURRENT, other]], [2030]);
    expect(yearly).toEqual(expected);
  });

  it("leaves out a job that ended the day before the switch year", async () => {
    const other = {
      startDate: "2025-03-01",
      endDate: "2029-12-31",
      monthly: ["300"],
    };
    const { yearly } = await switched([[CURRENT, other]], [2030]);
    expect(yearly).toEqual({ 2030: 7200 });
  });

  it("reads each switch's own year when a job ends between two", async () => {
    const other = {
      startDate: "2025-03-01",
      endDate: "2031-06-30",
      monthly: ["300"],
    };
    const { yearly } = await switched([[CURRENT, other]], [2030, 2033]);
    expect(yearly).toEqual({ 2030: 10800, 2031: 9000, 2032: 7200, 2033: 7200 });
  });

  it("keeps the switch's accounts in the catch-up years it adds", async () => {
    const saver = { ...CURRENT, monthly: ["3000"] };
    const { match } = await switched([[ENDED, saver]], [2030], {
      match: "1000",
    });
    // Turning 50, 60 and 64 changes the 401(k) limit; the ended job stays out at each.
    expect(match).toEqual({ 2030: 1000, 2035: 1000, 2045: 1000, 2049: 1000 });
  });

  it("saves nothing, not a share of pay, when only an ended job's are left", async () => {
    const { yearly, rate } = await switched([[ENDED]], [2030], { ira: false });
    expect({ yearly, rate }).toEqual({
      yearly: { 2030: 0 },
      rate: { 2030: 0 },
    });
  });

  it("counts a joint account, which has no job", async () => {
    const { yearly } = await switched([[ENDED, CURRENT]], [2030], {
      joint: true,
    });
    expect(yearly).toEqual({ 2030: 7800 });
  });

  it("goes by each person's own jobs", async () => {
    const sams = [{ ...CURRENT, endDate: "2031-06-30" }];
    const { yearly } = await switched([[ENDED, CURRENT], sams], [2030, 2033]);
    // From 2050, retirement, each followed job's rows are back: those that go on are read then.
    expect(yearly).toEqual({
      2030: 14400,
      2031: 11400,
      2032: 8400,
      2033: 8400,
      2050: 14400,
    });
  });
});
