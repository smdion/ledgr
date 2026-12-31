/**
 * Closing a year: what the save stores beside the accounts. Missing pay and a missing linked account
 * never stop it, an income that isn't known is stored as unknown, and the reviewed figures are
 * stored as sent. Invented households, with the clock in December 2026 and in January 2027.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { finalizeYearInput } from "@/lib/db/shapes/finalize-year-input";
import type { SalaryEntry } from "@/lib/db/shapes/salary-entry-defaults";
import {
  adminSession,
  createTestCallerFor,
  seedAppSetting,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { seedClosedYears, seedHistory } from "../helpers/history-seed";
import { netWorthRouter } from "@/server/routers/net-worth";
import { performanceRouter } from "@/server/routers/performance";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { StoredValuesRefused } from "@/server/services/stored-values/refusal";

const createTestCaller = createTestCallerFor({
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
});

/** A household with one $1,600 account in `year`, and a typed cash figure. */
async function household(
  run: (ctx: Ctx, perfId: number) => Promise<void>,
  year = 2026,
) {
  const ctx = await createTestCaller(adminSession);
  try {
    const perfId = seedPerformanceAccount(ctx.db);
    ctx.db
      .insert(schema.accountPerformance)
      .values({
        year,
        performanceAccountId: perfId,
        institution: "Example Funds",
        accountLabel: "401k",
        beginningBalance: "1000",
        totalContributions: "500",
        yearlyGainLoss: "100",
        endingBalance: "1600",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    seedAppSetting(ctx.db, "current_cash", 2500);
    await run(ctx, perfId);
  } finally {
    ctx.cleanup();
  }
}

const storedYear = ({ db }: Ctx, year = 2026) =>
  db
    .select()
    .from(schema.netWorthAnnual)
    .where(eq(schema.netWorthAnnual.yearEndDate, `${year}-12-31`))
    .get();

const recordPay = (
  { db }: Ctx,
  personId: number,
  salary: string,
  year = 2026,
) =>
  db.insert(schema.historicalSalaries).values({ personId, year, salary }).run();

/** A job to June 30, 2026 that the Salary Profile has no pay for. */
const jobWithNoPay = ({ db }: Ctx, personId: number) =>
  db
    .insert(schema.jobs)
    .values({
      personId,
      employerName: "Quiet Co",
      startDate: "2020-01-01",
      endDate: "2026-06-30",
    })
    .run();

describe("closing a year with pay Ledgr doesn't know", () => {
  it.each([
    ["December 2026", DECEMBER],
    ["January 2027", JANUARY],
  ])(
    "%s: the Salary Profile's pay is the estimate, with no pay on Historical",
    (_, now) => {
      vi.setSystemTime(now);
      return household(async (ctx) => {
        const alex = await seedPerson(ctx.db, "Alex");
        seedJob(ctx.db, alex, { annualSalary: "100000" });
        expect(
          (await ctx.caller.performance.getYearCloseFigures({ year: 2026 }))
            .income,
        ).toEqual({
          estimate: 100000,
          known: [{ name: "Alex", amount: 100000 }],
          missing: [],
        });
        await ctx.caller.performance.finalizeYear({ year: 2026 });
        expect(Number(storedYear(ctx)?.grossIncome)).toBe(100000);
      });
    },
  );

  it("the pay on Historical leads, and a job with no pay that ended before Dec 31 is still missing", () =>
    household(async (ctx) => {
      const alex = await seedPerson(ctx.db, "Alex");
      const sam = await seedPerson(ctx.db, "Sam");
      seedJob(ctx.db, alex, { annualSalary: "100000" });
      jobWithNoPay(ctx, sam);
      recordPay(ctx, alex, "98000");
      expect(
        (await ctx.caller.performance.getYearCloseFigures({ year: 2026 }))
          .income,
      ).toEqual({
        estimate: null,
        known: [{ name: "Alex", amount: 98000 }],
        missing: ["Sam"],
      });
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      expect(storedYear(ctx)).toMatchObject({ grossIncome: null });
    }));

  it.each([
    ["nobody is listed", []],
    ["nobody worked", ["Alex"]],
    ["two people didn't work", ["Alex", "Sam"]],
  ])("is unknown, never zero dollars, when %s", (_, names) =>
    household(async (ctx) => {
      for (const name of names) await seedPerson(ctx.db, name);
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      expect(storedYear(ctx)).toMatchObject({ grossIncome: null });
    }),
  );

  it("a $0 that was entered is $0", () =>
    household(async (ctx) => {
      recordPay(ctx, await seedPerson(ctx.db, "Alex"), "0");
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      expect(Number(storedYear(ctx)?.grossIncome)).toBe(0);
      expect(storedYear(ctx)?.grossIncome).not.toBeNull();
    }));

  it("two years late, today's Salary Profile isn't taken for that year's pay", () =>
    household(async (ctx) => {
      const alex = await seedPerson(ctx.db, "Alex");
      seedJob(ctx.db, alex, { annualSalary: "100000" });
      await ctx.caller.performance.finalizeYear({ year: 2025 });
      expect(storedYear(ctx, 2025)).toMatchObject({ grossIncome: null });
    }, 2025));

  it("a Salary Profile entry Ledgr can't read stops the close", () =>
    household(async (ctx) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      const alex = await seedPerson(ctx.db, "Alex");
      const jobId = seedJob(ctx.db, alex, { annualSalary: "100000" });
      ctx.db
        .update(schema.salaryProfiles)
        .set({
          // eslint-disable-next-line no-restricted-syntax -- a stored entry of another shape, as the column can hold it
          salaries: { [String(jobId)]: 7 as unknown as SalaryEntry },
        })
        .run();
      await expect(
        ctx.caller.performance.finalizeYear({ year: 2026 }),
      ).rejects.toThrow(StoredValuesRefused);
      vi.restoreAllMocks();
    }));
});

describe("closing an open year that already holds figures", () => {
  it("keeps a restored row's income when pay gives none, until a blank is sent", async () => {
    for (const blank of [false, true])
      await household(async (ctx) => {
        ctx.db
          .insert(schema.netWorthAnnual)
          .values({
            yearEndDate: "2026-12-30",
            grossIncome: "105000",
            portfolioByTaxLocation: { retirement: {}, portfolio: {} },
          })
          .run();
        const { income } = await ctx.caller.performance.getYearCloseFigures({
          year: 2026,
        });
        expect(income.estimate).toBe(105000);
        const figures = {
          cash: "0",
          houseValue: "0",
          otherLiabilities: "0",
          grossIncome: null,
        };
        await ctx.caller.performance.finalizeYear({
          year: 2026,
          figures: blank ? figures : undefined,
        });
        const stored = storedYear(ctx)?.grossIncome;
        expect(stored === null ? null : Number(stored)).toBe(
          blank ? null : 105000,
        );
      });
  });

  it("closes a category with no accounts on the lifetime the page shows", () =>
    household(async (ctx) => {
      const year = { category: "HSA", beginningBalance: "1000" };
      seedClosedYears(ctx.db, 2025);
      seedHistory(ctx.db, {
        ...year,
        year: 2025,
        endingBalance: "1000",
        lifetimeContributions: "10500",
      });
      seedHistory(ctx.db, { ...year, year: 2026, endingBalance: "1000" });
      const lifetime = async (category: string) =>
        (await ctx.caller.performance.computeSummary()).annualRows.find(
          (r) => r.year === 2026 && r.category === category,
        )?.lifetimeContributions;
      expect(await lifetime("HSA")).toBe(10500);
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      expect(await lifetime("HSA")).toBe(10500);
      expect(await lifetime("Portfolio")).toBe(11000);
    }));
});

describe("closing a year with the figures its review showed", () => {
  const figures = {
    cash: "24000.10",
    houseValue: "400000",
    otherLiabilities: "3500.55",
    grossIncome: "105000",
  };

  it("stores them as sent, and changes nothing today's figures read", () =>
    household(async (ctx) => {
      await ctx.caller.performance.finalizeYear({ year: 2026, figures });
      const stored = storedYear(ctx);
      expect({
        cash: Number(stored?.cash),
        houseValue: Number(stored?.houseValue),
        otherLiabilities: Number(stored?.otherLiabilities),
        grossIncome: Number(stored?.grossIncome),
      }).toEqual({
        cash: 24000.1,
        houseValue: 400000,
        otherLiabilities: 3500.55,
        grossIncome: 105000,
      });
      const cash = ctx.db
        .select()
        .from(schema.appSettings)
        .where(eq(schema.appSettings.key, "current_cash"))
        .get();
      expect(cash?.value).toBe(2500);
    }));

  it("a blank income is stored as unknown over an estimate, and a typed 0 as $0", async () => {
    for (const grossIncome of [null, "0"])
      await household(async (ctx) => {
        const alex = await seedPerson(ctx.db, "Alex");
        seedJob(ctx.db, alex, { annualSalary: "100000" });
        await ctx.caller.performance.finalizeYear({
          year: 2026,
          figures: { ...figures, grossIncome },
        });
        const stored = storedYear(ctx)?.grossIncome;
        if (grossIncome === null) expect(stored).toBeNull();
        else expect(Number(stored)).toBe(0);
        expect(stored === null).toBe(grossIncome === null);
      });
  });

  it("without them, stores what the review shows", () =>
    household(async (ctx) => {
      const shown = await ctx.caller.performance.getYearCloseFigures({
        year: 2026,
      });
      expect(shown).toMatchObject({ cash: 2500, cashFetchedOn: null });
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      expect(Number(storedYear(ctx)?.cash)).toBe(2500);
    }));

  it("refuses a figure that isn't a number, or is past what its column holds", () => {
    const sent = (over: object) =>
      finalizeYearInput.safeParse({
        year: 2026,
        figures: { ...figures, ...over },
      });
    expect(sent({}).success).toBe(true);
    expect(sent({ grossIncome: null }).success).toBe(true);
    for (const field of Object.keys(figures))
      for (const typed of ["abc", "", "1,200", "NaN", "9999999999999"])
        expect(
          sent({ [field]: typed }).error?.issues.map((i) => i.path.at(-1)),
        ).toEqual([field]);
  });
});

describe("closing a year while the budget app doesn't list a linked account", () => {
  it.each([
    ["ynab", false],
    ["actual", false],
    ["ynab", true],
    ["actual", true],
  ] as const)(
    "%s (accounts fetched: %s): counts it, and closes",
    (service, fetched) =>
      household(async (ctx) => {
        const linked = (localId: string, remoteAccountId: string) => ({
          localId,
          localName: localId,
          remoteAccountId,
          syncDirection: "pull" as const,
        });
        seedAppSetting(ctx.db, "active_budget_api", service);
        ctx.db
          .insert(schema.apiConnections)
          .values({
            service,
            config: { serverUrl: "http://budget.example" },
            accountMappings: [
              linked("creditCard", "card-gone"),
              linked("cash", "cash-gone"),
              linked("cash", "cash-listed"),
            ],
          })
          .run();
        if (fetched)
          ctx.db
            .insert(schema.budgetApiCache)
            .values({
              service,
              cacheKey: "accounts",
              data: [{ id: "cash-listed", name: "Everyday", balance: 900 }],
              fetchedAt: new Date(2027, 0, 3, 21),
            })
            .run();
        expect(
          await ctx.caller.performance.getYearCloseFigures({ year: 2026 }),
        ).toMatchObject(
          fetched
            ? {
                cash: 900,
                cashFetchedOn: "2027-01-03",
                missing: { cashAccounts: 1, creditCards: 1 },
              }
            : {
                cash: 2500,
                cashFetchedOn: null,
                missing: { cashAccounts: 0, creditCards: 1 },
              },
        );
        await ctx.caller.performance.finalizeYear({ year: 2026 });
        expect(Number(storedYear(ctx)?.cash)).toBe(fetched ? 900 : 2500);
      }),
  );
});

describe("the closed year's tax split", () => {
  const closedSplit = (dates: Record<string, string>) => {
    let split: unknown;
    return household(async (ctx, perfId) => {
      for (const [date, amount] of Object.entries(dates))
        seedSnapshot(ctx.db, date, [{ performanceAccountId: perfId, amount }]);
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      split = storedYear(ctx)?.portfolioByTaxLocation;
    }).then(() => split);
  };

  it("is from the year's own last snapshot, not a January one nearer Dec 31", async () => {
    expect(
      await closedSplit({ "2026-12-15": "1500", "2027-01-03": "1700" }),
    ).toEqual({ retirement: { preTax: 1500 }, portfolio: {} });
  });

  it("follows a correction to that snapshot made after the close", () =>
    household(async (ctx, perfId) => {
      const snapshotId = seedSnapshot(ctx.db, "2026-12-31", [
        { performanceAccountId: perfId, amount: "1600" },
      ]);
      await ctx.caller.performance.finalizeYear({ year: 2026 });
      const splitOf2026 = async () => {
        clearSharedBuilds();
        const { years } = await ctx.caller.netWorth.computeDetailedHistory();
        return years.find((r) => r.year === 2026)?.portfolioByTaxLocation;
      };
      expect(await splitOf2026()).toEqual({
        retirement: { preTax: 1600 },
        portfolio: {},
      });
      const row = ctx.db
        .select()
        .from(schema.portfolioAccounts)
        .where(eq(schema.portfolioAccounts.snapshotId, snapshotId))
        .get()!;
      await ctx.caller.netWorth.portfolioSnapshots.updateAccount({
        id: row.id,
        amount: "1550",
      });
      expect(await splitOf2026()).toEqual({
        retirement: { preTax: 1550 },
        portfolio: {},
      });
      // With no snapshot of its own any more, the year keeps the split stored at its close.
      await ctx.caller.netWorth.portfolioSnapshots.delete({ id: snapshotId });
      expect(await splitOf2026()).toEqual({
        retirement: { preTax: 1600 },
        portfolio: {},
      });
    }));

  it("is from the nearest one when the year has none of its own", async () => {
    expect(
      await closedSplit({ "2025-12-15": "1200", "2027-01-03": "1700" }),
    ).toEqual({ retirement: { preTax: 1700 }, portfolio: {} });
  });
});
