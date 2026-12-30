/**
 * Contributions and the year-end history count a job's checks on the
 * household's calendar day, not on the UTC day of an instant. Near midnight
 * the two differ: behind UTC the evening is already tomorrow in UTC, ahead of
 * UTC the morning is still yesterday. Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedAppSetting,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import { contributionRouter } from "@/server/routers/contribution";
import { buildYearEndHistory } from "@/server/services/net-worth/year-end-history";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

// Biweekly from Fri 2026-01-09: Fri 2026-08-07 is the year's 16th of 26 paydays.
const ANCHOR = "2026-01-09";
// The performance data was entered at 20:00 CDT on Aug 6 (01:00 UTC on Aug 7).
const PERF_STAMP = "2026-08-07T01:00:00.000Z";

describe("contributions: the as-of is the household's calendar day", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let profileId = 0;
  const savedTz = process.env.TZ;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-07T12:00:00Z"));
    ctx = await createTestCaller(createViewerSessionWithPermissions([]));
    const { db } = ctx;
    const alex = await seedPerson(db, "Alex Example", "1985-06-10");
    const jobId = seedJob(db, alex, {
      employerName: "Biweekly Co",
      annualSalary: "78000",
      payPeriod: "biweekly",
      payWeek: "even",
      anchorPayDate: ANCHOR,
      startDate: "2019-04-01",
    });
    const perfId = seedPerformanceAccount(db, { ownerPersonId: alex });
    db.insert(sqliteSchema.accountPerformance)
      .values({
        year: 2026,
        institution: "Example Bank",
        accountLabel: "Example 401k",
        performanceAccountId: perfId,
        beginningBalance: "0",
        totalContributions: "4500",
        employerContributions: "0",
        figuresThrough: "2026-08-06",
        yearlyGainLoss: "0",
        endingBalance: "4500",
        parentCategory: "Retirement",
      } as typeof sqliteSchema.accountPerformance.$inferInsert)
      .run();
    const accountId = db
      .insert(sqliteSchema.contributionAccounts)
      .values({
        personId: alex,
        jobId,
        accountType: "401k",
        parentCategory: "Retirement",
        taxTreatment: "pre_tax",
        employerMatchType: "none",
        isActive: true,
        performanceAccountId: perfId,
      })
      .returning({ id: sqliteSchema.contributionAccounts.id })
      .get().id;
    profileId = seedContributionProfile(db, {
      name: "Example profile",
      contributionActiveFields: {
        contributionAccounts: {
          [String(accountId)]: {
            contributionValue: "300",
            contributionMethod: "fixed_per_period",
          },
        },
        deductions: {},
      },
    });
    db.delete(sqliteSchema.appSettings)
      .where(eq(sqliteSchema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID))
      .run();
    seedAppSetting(db, SK_ACTIVE_CONTRIB_PROFILE_ID, profileId);
    seedAppSetting(db, "performance_last_updated", PERF_STAMP);
    // The year-end history's live row for this year reads the latest snapshot.
    seedSnapshot(db, "2026-08-01", [
      { performanceAccountId: perfId, amount: "4500", ownerPersonId: alex },
    ]);
  });
  afterAll(() => {
    process.env.TZ = savedTz;
    ctx.cleanup();
    vi.useRealTimers();
  });

  /** Alex's contribution summary in `tz` with the clock at `instant`. */
  const alexAt = async (tz: string, instant: string) => {
    process.env.TZ = tz;
    vi.setSystemTime(new Date(instant));
    const s = await ctx.caller.contribution.computeSummary({
      contributionProfileId: profileId,
    });
    return s.people.find((p) => p.person.name === "Alex Example")!;
  };

  it("behind UTC, the evening before a payday hasn't paid it (Chicago)", async () => {
    // 20:00 CDT on Aug 6 is 01:00 UTC on Aug 7, the payday: 15 paid, 11 left.
    const chicago = "America/Chicago";
    const evening = await alexAt(chicago, "2026-08-06T20:00:00-05:00");
    const noon = await alexAt(chicago, "2026-08-06T12:00:00-05:00");
    expect(evening.checksLeft).toBe(11);
    expect(evening).toEqual(noon);
  });

  it("ahead of UTC, the morning of a payday has paid it (Tokyo)", async () => {
    // 08:00 JST on Aug 7 is 23:00 UTC on Aug 6: 16 paid, 10 left.
    const tokyo = "Asia/Tokyo";
    const morning = await alexAt(tokyo, "2026-08-07T08:00:00+09:00");
    const noon = await alexAt(tokyo, "2026-08-07T12:00:00+09:00");
    expect(morning.checksLeft).toBe(10);
    expect(morning).toEqual(noon);
  });

  it("the evening of Dec 31 stays in its year behind UTC (Chicago)", async () => {
    // 20:00 CST on Dec 31 is 02:00 UTC on Jan 1: all 26 of 2026's checks paid.
    const chicago = "America/Chicago";
    const evening = await alexAt(chicago, "2026-12-31T20:00:00-06:00");
    const noon = await alexAt(chicago, "2026-12-31T12:00:00-06:00");
    expect(evening.checksLeft).toBe(0);
    expect(evening).toEqual(noon);
  });

  it("a payday after the record's day is a check to fill (Chicago)", async () => {
    // Recorded through Aug 6, read on Aug 7: 15 checks of $300 are in, Aug 7's is estimated, and
    // the 10 after it are to come.
    const alex = await alexAt("America/Chicago", "2026-08-07T12:00:00-05:00");
    expect(alex.accountTypes[0]).toMatchObject({
      soFar: { isEstimated: true },
      views: { ytd: { totalContrib: 4_800 } },
    });
    expect(alex.accountTypes[0]!.views.blended.totalContrib).toBe(7_800);
  });

  it("the year-end history's YTD ratio reads the data's local day (Chicago)", async () => {
    // Checks paid by Aug 6 (15) of the year's 26, not by Aug 7 (16).
    process.env.TZ = "America/Chicago";
    const history = await buildYearEndHistory(
      ctx.rawDb,
      new Date("2026-08-08T12:00:00-05:00"),
      {},
    );
    const row = history.find((h) => h.year === 2026)!;
    expect(row.ytdRatio).toBeCloseTo(15 / 26, 10);
  });

  it("the year-end history's YTD ratio stays in its year on Dec 31 evening (Chicago)", async () => {
    // Data entered at 20:00 CST on Dec 31 (02:00 UTC on Jan 1): all 26 checks paid.
    process.env.TZ = "America/Chicago";
    ctx.db
      .update(sqliteSchema.appSettings)
      .set({ value: "2027-01-01T02:00:00.000Z" })
      .where(eq(sqliteSchema.appSettings.key, "performance_last_updated"))
      .run();
    const history = await buildYearEndHistory(
      ctx.rawDb,
      new Date("2026-12-31T21:00:00-06:00"),
      {},
    );
    const row = history.find((h) => h.year === 2026)!;
    expect(row.ytdRatio).toBeCloseTo(1, 10);
  });
});
