/**
 * Historical in January: the year that just ended keeps a row until it is closed, holding what
 * closing it would store. Net Worth and Assets don't read that row. Invented households.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { withNetWorthChanges } from "@/lib/pure/net-worth/year-end-change";
import {
  adminSession,
  createTestCallerFor,
  seedAppSetting,
  seedPerformanceAccount,
  seedPerson,
  viewerSession,
} from "./setup";
import { assetsRouter } from "@/server/routers/assets";
import { historicalRouter } from "@/server/routers/historical";
import { netWorthRouter } from "@/server/routers/net-worth";
import { performanceRouter } from "@/server/routers/performance";

const createTestCaller = createTestCallerFor({
  assets: assetsRouter,
  historical: historicalRouter,
  netWorth: netWorthRouter,
  performance: performanceRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
const DECEMBER = new Date(2026, 11, 20, 12);
const JANUARY = new Date(2027, 0, 5, 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: JANUARY });
});
afterEach(() => {
  vi.useRealTimers();
  clearSharedBuilds();
});

const ZEROS = {
  grossIncome: "0",
  combinedAgi: "0",
  houseValue: "0",
  retirementTotal: "0",
  hsa: "0",
  ltBrokerage: "0",
  espp: "0",
  rBrokerage: "0",
  otherAssets: "0",
  mortgageBalance: "0",
  otherLiabilities: "0",
};

/** 2025 closed on $1,000 and $2,000 cash; 2026 open, its account row at $1,600 and $2,500 cash. */
async function household(
  run: (ctx: Ctx, perfId: number) => Promise<void>,
  session = adminSession,
) {
  const ctx = await createTestCaller(session);
  try {
    const perfId = seedPerformanceAccount(ctx.db);
    const account = {
      performanceAccountId: perfId,
      institution: "Example Funds",
      accountLabel: "401k",
      employerContributions: "0",
      fees: "0",
      distributions: "0",
      isActive: true,
      parentCategory: "Retirement" as const,
    };
    ctx.db
      .insert(schema.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "1000",
        totalContributions: "500",
        yearlyGainLoss: "100",
        endingBalance: "1600",
      })
      .run();
    ctx.db
      .insert(schema.netWorthAnnual)
      .values({
        ...ZEROS,
        yearEndDate: "2025-12-31",
        cash: "2000",
        portfolioTotal: "1000",
        retirementTotal: "1000",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    seedAppSetting(ctx.db, "current_cash", 2500);
    await run(ctx, perfId);
  } finally {
    ctx.cleanup();
  }
}

/** Saved as the snapshot form saves them, which sets the year's ending balances too. */
const snapshots = async (
  { caller }: Ctx,
  performanceAccountId: number,
  amounts: Record<string, string>,
) => {
  for (const [snapshotDate, amount] of Object.entries(amounts))
    await caller.netWorth.portfolioSnapshots.create({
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
};

const history = async ({ caller }: Ctx) => {
  clearSharedBuilds();
  return (await caller.historical.computeSummary()).history;
};
const yearRow = async (ctx: Ctx, year = 2026) =>
  (await history(ctx)).find((row) => row.year === year);
const yearsOf = (rows: readonly { year: number }[]) => rows.map((r) => r.year);

describe("Historical's row for this year", () => {
  beforeEach(() => {
    vi.setSystemTime(DECEMBER);
  });

  it("ends at the balance Performance recorded after the snapshot, so the row adds up", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, { "2026-12-01": "1650" });
      const record = ctx.db.select().from(schema.accountPerformance).get()!;
      await ctx.caller.performance.batchUpdateAccounts({
        accounts: [
          {
            id: record.id,
            totalContributions: "560",
            employerContributions: "0",
            distributions: "0",
            rollovers: "0",
            fees: "0",
            yearlyGainLoss: "140",
            endingBalance: "1700",
          },
        ],
      });
      // 1,000 + 560 + 140 = 1,700. Net worth stays at the snapshot's 1,650, plus 2,500 cash.
      expect(await yearRow(ctx)).toMatchObject({
        isCurrent: true,
        perfBeginningBalance: 1000,
        perfContributions: 560,
        perfGainLoss: 140,
        perfEndingBalance: 1700,
        portfolioTotal: 1650,
        netWorth: 4150,
      });
    }));

  it("ends at a later snapshot too, whose balances the records take, before the gain is updated", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, { "2026-12-01": "1650" });
      // 1,000 + 500 + 100 is 1,600: the other 50 is gain nobody has recorded yet.
      expect(await yearRow(ctx)).toMatchObject({
        perfBeginningBalance: 1000,
        perfContributions: 500,
        perfGainLoss: 100,
        perfEndingBalance: 1650,
        portfolioTotal: 1650,
      });
    }));

  it("leaves out a snapshot account that Performance doesn't track", () =>
    household(async (ctx, perfId) => {
      const account = {
        institution: "Example Funds",
        taxType: "preTax" as const,
        accountType: "401k" as const,
        ownerPersonId: null,
      };
      await ctx.caller.netWorth.portfolioSnapshots.create({
        snapshotDate: "2026-12-01",
        accounts: [
          { ...account, amount: "1600", performanceAccountId: perfId },
          { ...account, amount: "300", performanceAccountId: null },
        ],
      });
      // 1,000 + 500 + 100 = 1,600; the snapshot holds 1,900.
      expect(await yearRow(ctx)).toMatchObject({
        perfEndingBalance: 1600,
        portfolioTotal: 1900,
        netWorth: 4400,
      });
    }));
});

describe("Historical in January, before the year that ended is closed", () => {
  it("keeps that year's row, at its own last balances", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, {
        "2026-12-31": "1650",
        "2027-01-04": "1700",
      });
      const rows = await history(ctx);
      expect(yearsOf(rows)).toEqual([2025, 2026, 2027]);
      expect(rows[1]).toMatchObject({
        notClosed: true,
        isCurrent: false,
        yearEndDate: "2026-12-31",
        portfolioTotal: 1650,
        portfolioByType: { "401k": 1650 },
        cash: 2500,
        netWorth: 4150,
        perfBeginningBalance: 1000,
        perfContributions: 500,
        perfGainLoss: 100,
        perfEndingBalance: 1650,
        // Nobody's pay is known, nor the AGI: neither is $0.
        grossIncome: null,
        combinedAgi: null,
      });
      expect(rows[0]).not.toHaveProperty("notClosed");
      expect(rows[2]).not.toHaveProperty("notClosed");
      // 3,000 at 2025's close, 4,150 at 2026's end, 1,700 + 2,500 now.
      expect(withNetWorthChanges(rows).map((r) => r.change)).toEqual([
        null,
        1150,
        50,
      ]);
    }));

  it("with no snapshot that year, shows its account rows' balances, never today's", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, {
        "2025-12-20": "1000",
        "2027-01-04": "1700",
      });
      expect(await yearRow(ctx)).toMatchObject({
        portfolioTotal: 1600,
        perfEndingBalance: 1600,
        netWorth: 4100,
      });
    }));

  it("shows the figures the Close window shows, and closing it stores the same", () =>
    household(async (ctx, perfId) => {
      const sam = await seedPerson(ctx.db, "Sam");
      const robin = await seedPerson(ctx.db, "Robin", "1988-05-01");
      for (const [personId, salary] of [
        [sam, "90000"],
        [robin, "60000"],
      ] as const)
        ctx.db
          .insert(schema.historicalSalaries)
          .values({ personId, year: 2026, salary })
          .run();
      ctx.db
        .insert(schema.homeImprovementItems)
        .values({ year: 2024, description: "Fence", cost: "4000" })
        .run();
      ctx.db
        .insert(schema.otherAssetItems)
        .values({ name: "Boat", year: 2024, value: "8000" })
        .run();
      // An account the snapshot doesn't hold keeps its own ending balance.
      const otherId = seedPerformanceAccount(ctx.db, {
        institution: "Old Plan",
      });
      ctx.db
        .insert(schema.accountPerformance)
        .values({
          year: 2026,
          performanceAccountId: otherId,
          institution: "Old Plan",
          accountLabel: "401k",
          beginningBalance: "20000",
          totalContributions: "0",
          yearlyGainLoss: "0",
          endingBalance: "20000",
          parentCategory: "Retirement",
        })
        .run();
      await snapshots(ctx, perfId, {
        "2026-12-31": "1650",
        "2027-01-04": "1700",
      });

      const { notClosed, ...open } = (await yearRow(ctx))! as Record<
        string,
        unknown
      >;
      expect(notClosed).toBe(true);
      expect(open).toMatchObject({
        portfolioTotal: 21650,
        perfEndingBalance: 21650,
      });
      const shown = await ctx.caller.performance.getYearCloseFigures({
        year: 2026,
      });
      expect(open).toMatchObject({
        cash: shown.cash,
        houseValue: shown.houseValue,
        otherAssets: shown.otherAssets,
        mortgageBalance: shown.mortgageBalance,
        otherLiabilities: shown.otherLiabilities,
        grossIncome: 150000,
        homeImprovements: 4000,
        salaryDetails: { Sam: { base: 90000 }, Robin: { base: 60000 } },
      });

      await ctx.caller.performance.finalizeYear({ year: 2026 });
      const rows = await history(ctx);
      expect(yearsOf(rows)).toEqual([2025, 2026, 2027]);
      // The close stores the tax split, which this page doesn't show, and the return to six
      // decimals.
      const closed = { ...rows[1]!, portfolioByTaxLocation: null };
      expect(closed).toEqual({
        ...open,
        perfReturnPct: closed.perfReturnPct,
      });
      expect(closed.perfReturnPct).toBeCloseTo(Number(open.perfReturnPct), 6);
    }));

  it("leaves income unknown while one of two people has no pay", () =>
    household(async (ctx) => {
      const sam = await seedPerson(ctx.db, "Sam");
      const robin = await seedPerson(ctx.db, "Robin", "1988-05-01");
      // The Salary Profile has no pay for the job Robin held to June.
      ctx.db
        .insert(schema.jobs)
        .values({
          personId: robin,
          employerName: "Quiet Co",
          startDate: "2020-01-01",
          endDate: "2026-06-30",
        })
        .run();
      ctx.db
        .insert(schema.historicalSalaries)
        .values({ personId: sam, year: 2026, salary: "90000" })
        .run();
      const row = await yearRow(ctx);
      expect(row?.grossIncome).toBeNull();
      expect(Object.keys(row?.salaryDetails ?? {})).toEqual(["Sam"]);
    }));

  it("shows a viewer the same row", () =>
    household(async (ctx) => {
      expect(await yearRow(ctx)).toMatchObject({
        notClosed: true,
        netWorth: 4100,
      });
    }, viewerSession));

  it("adds no row in December, for an older year, or for a year with no accounts", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, { "2026-12-15": "1650" });
      vi.setSystemTime(DECEMBER);
      const december = await history(ctx);
      expect(yearsOf(december)).toEqual([2025, 2026]);
      expect(december[1]).toMatchObject({ isCurrent: true });
      expect(december[1]).not.toHaveProperty("notClosed");
      vi.setSystemTime(new Date(2028, 0, 5, 12));
      expect(yearsOf(await history(ctx))).toEqual([2025, 2028]);
    }));

  it("doesn't reach Net Worth, its spreadsheet or Assets, which keep their years", () =>
    household(async (ctx, perfId) => {
      await snapshots(ctx, perfId, {
        "2026-12-31": "1650",
        "2027-01-04": "1700",
      });
      await history(ctx);
      const { netWorth, assets } = ctx.caller;
      const chart = await netWorth.listHistory();
      const sheet = await netWorth.computeDetailedHistory();
      const owned = await assets.computeSummary();
      expect(JSON.stringify(chart)).not.toContain("2026");
      expect(yearsOf(sheet.years)).toEqual([2025, 2027]);
      expect(yearsOf(owned.history)).toEqual([2025, 2027]);
    }));
});
