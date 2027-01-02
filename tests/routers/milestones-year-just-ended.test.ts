/**
 * Milestones in January: what was reached in the year that just ended is dated that year, before
 * it is closed and after. An invented household, set up through the saves its pages make.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  SK_MILESTONE_CUSTOM_GOALS,
  SK_MILESTONE_FIRST_REACHED,
} from "@/lib/constants/settings-keys";
import {
  evaluateMilestones,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { sinceLastYear } from "@/lib/pure/advice/milestones/milestone-summaries";
import { createRequestScope } from "@/server/data/request-scope";
import { activeMilestoneInput } from "@/server/services/advice/milestone-inputs";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import {
  createTestCallerFor,
  seedAppSetting,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import { milestonesRouter } from "@/server/routers/milestones";
import { netWorthRouter } from "@/server/routers/net-worth";
import { performanceRouter } from "@/server/routers/performance";

const createTestCaller = createTestCallerFor({
  milestones: milestonesRouter,
  netWorth: netWorthRouter,
  performance: performanceRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 0, 5, 12) });
});
afterEach(() => {
  vi.useRealTimers();
  clearSharedBuilds();
});

const FLOWS = {
  employerContributions: "0",
  distributions: "0",
  rollovers: "0",
  fees: "0",
};
const GOAL = {
  id: "house",
  label: "House money",
  metric: "liquid",
  target: 300_000,
  todaysDollars: false,
  setYear: 2025,
} as const;

/** Sam, 36, earns $100,000 and holds $10,000 cash. Investments end 2025 at $240,000, which is 2.5×
 *  pay with the cash, and 2026 at $300,000, which is 3.1×. 2025 is closed. It is January 5, 2027. */
async function household(run: (ctx: Ctx) => Promise<void>) {
  const ctx = await createTestCaller();
  try {
    const { caller, db } = ctx;
    seedJob(db, await seedPerson(db, "Sam"), { annualSalary: "100000" });
    seedAppSetting(db, "current_cash", 10_000);
    seedAppSetting(db, SK_MILESTONE_CUSTOM_GOALS, [GOAL]);
    const performanceAccountId = seedPerformanceAccount(db, {
      institution: "Example Funds",
    });
    db.insert(schema.accountPerformance)
      .values({
        ...FLOWS,
        year: 2025,
        performanceAccountId,
        institution: "Example Funds",
        accountLabel: "401k",
        parentCategory: "Retirement",
        beginningBalance: "210000",
        totalContributions: "20000",
        yearlyGainLoss: "10000",
        endingBalance: "240000",
      })
      .run();
    await caller.performance.finalizeYear({ year: 2025 });

    const saveSnapshot = (snapshotDate: string, amount: string) =>
      caller.netWorth.portfolioSnapshots.create({
        snapshotDate,
        accounts: [
          {
            institution: "Example Funds",
            taxType: "preTax",
            accountType: "401k",
            amount,
            ownerPersonId: null,
            performanceAccountId,
          },
        ],
      });
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    await saveSnapshot("2026-12-31", "300000");
    const open = db
      .select()
      .from(schema.accountPerformance)
      .all()
      .find((row) => row.year === 2026)!;
    // The gain is more than what went in: closing 2026 makes it a year that grew by more.
    await caller.performance.batchUpdateAccounts({
      accounts: [
        {
          ...FLOWS,
          id: open.id,
          totalContributions: "20000",
          yearlyGainLoss: "40000",
          endingBalance: "300000",
        },
      ],
    });
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    await saveSnapshot("2027-01-04", "301000");
    await run(ctx);
  } finally {
    ctx.cleanup();
  }
}

/** The milestones as Milestones judges them on the active profiles. */
async function milestones({ rawDb }: Ctx) {
  clearSharedBuilds();
  const scope = createRequestScope(rawDb, new Date(), null);
  const results = evaluateMilestones(
    await activeMilestoneInput({ db: rawDb, scope }),
  );
  return (id: MilestoneResult["id"]) => results.find((r) => r.id === id)!;
}
const yearsPage = async ({ caller }: Ctx) => {
  clearSharedBuilds();
  return (await caller.milestones.computeInputs({})).years;
};

describe("Milestones in January, before the year that ended is closed", () => {
  it("dates what that year reached to that year", () =>
    household(async (ctx) => {
      const of = await milestones(ctx);
      expect(of("moneyGuyCheckpoints").achievements).toContainEqual({
        year: 2026,
        label: "3.0× income",
        isBelowNow: false,
      });
      expect(of("custom:house")).toMatchObject({
        status: "reached",
        reachedYear: 2026,
      });
      // Reached by the end of 2025, so the added year moves nothing.
      expect(of("first100k").reachedYear).toBe(2025);
      expect((await yearsPage(ctx)).map((y) => y.year)).toEqual([
        2025, 2026, 2027,
      ]);
    }));

  it("waits for the close before it counts that year's growth or compares with it", () =>
    household(async (ctx) => {
      expect((await milestones(ctx))("investmentsSaveHarder")).toMatchObject({
        reachedYear: null,
        headline: "2025: $10,000 growth vs $20,000 saved",
      });
      expect(sinceLastYear(await yearsPage(ctx))?.fromYear).toBe(2025);
    }));

  it("keeps the same years once the year is closed, and its growth counts", () =>
    household(async (ctx) => {
      const datesOf = (of: Awaited<ReturnType<typeof milestones>>) =>
        [
          "moneyGuyCheckpoints" as const,
          "wealthFormula" as const,
          "custom:house" as const,
          "first100k" as const,
        ].map((id) => of(id).achievements);
      const open = datesOf(await milestones(ctx));
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      const of = await milestones(ctx);
      expect(datesOf(of)).toEqual(open);
      expect(of("investmentsSaveHarder").reachedYear).toBe(2026);
      expect(sinceLastYear(await yearsPage(ctx))?.fromYear).toBe(2026);
    }));

  it("records a newly seen one under that year, and leaves a day already recorded", () =>
    household(async (ctx) => {
      seedAppSetting(ctx.db, SK_MILESTONE_FIRST_REACHED, {
        since: "2026-02-01",
        reached: { first100k: "2027-01-02" },
      });
      const record = await ctx.caller.milestones.recordReached();
      expect(record?.reached).toMatchObject({
        "custom:house": "2026",
        first100k: "2027-01-02",
      });
    }));
});
