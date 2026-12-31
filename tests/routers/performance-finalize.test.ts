/** finalizeYear end to end (async transactions run on SQLite through
 *  withAsyncTransactions). */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  createTestCallerFor,
  seedAppSetting,
  seedBudgetItem,
  seedBudgetProfile,
  seedRetirementProfile,
  seedPerformanceAccount,
} from "./setup";
import { performanceRouter } from "@/server/routers/performance";
import { seedClosedYears, seedHistory } from "../helpers/history-seed";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  performance: performanceRouter,
});

describe("performance.finalizeYear", () => {
  it("closes the year, starts the next, and can't run twice", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const perfId = seedPerformanceAccount(db);
      db.insert(schema.accountPerformance)
        .values({
          year: 2024,
          performanceAccountId: perfId,
          institution: "Fidelity",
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
      await caller.performance.finalizeYear({ year: 2024 });
      const { annualRows } = await caller.performance.computeSummary();
      expect(
        annualRows.map((r) => [r.year, r.category, r.isFinalized]),
      ).toEqual(
        [2024, 2025].flatMap((year) =>
          ["401k/IRA", "Portfolio", "Retirement"].map((category) => [
            year,
            category,
            year === 2024,
          ]),
        ),
      );
      expect(
        annualRows.find((r) => r.category === "Portfolio")?.endingBalance,
      ).toBe(1600);
      // Nothing but the close itself is stored of the year's totals.
      expect(db.select().from(schema.performanceHistory).all()).toEqual([]);
      // The closed year's money runs through its last day; the next year holds none yet.
      const records = db.select().from(schema.accountPerformance).all();
      expect(records.map((r) => [r.year, r.figuresThrough])).toEqual([
        [2024, "2024-12-31"],
        [2025, null],
      ]);
      await expect(
        caller.performance.finalizeYear({ year: 2024 }),
      ).rejects.toThrow(/already finalized/);
    });
  });

  it("Portfolio is the account categories' sum, Retirement rollup aside", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const add = (accountType: string, end: string) => {
        const id = seedPerformanceAccount(db, {
          institution: `Example ${accountType}`,
          accountType,
          accountLabel: accountType,
          parentCategory:
            accountType === "brokerage" ? "Portfolio" : "Retirement",
        });
        db.insert(schema.accountPerformance)
          .values({
            year: 2024,
            performanceAccountId: id,
            institution: `Example ${accountType}`,
            accountLabel: accountType,
            beginningBalance: end,
            totalContributions: "0",
            yearlyGainLoss: "0",
            endingBalance: end,
            employerContributions: "0",
            fees: "0",
            distributions: "0",
            isActive: true,
            parentCategory:
              accountType === "brokerage" ? "Portfolio" : "Retirement",
          })
          .run();
      };
      add("401k", "100000");
      add("hsa", "20000");
      add("brokerage", "50000");
      await caller.performance.finalizeYear({ year: 2024 });
      const { annualRows } = await caller.performance.computeSummary();
      const portfolio = annualRows.find((r) => r.category === "Portfolio");
      expect(portfolio?.endingBalance).toBe(170000);
    });
  });

  it("carries lifetime across a gap year", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      // 2022 is the last year on file before 2024; 2023 has no rows.
      seedClosedYears(db, 2022);
      seedHistory(db, {
        year: 2022,
        category: "401k/IRA",
        endingBalance: "1000",
        lifetimeGains: "1000",
      });
      db.insert(schema.accountPerformance)
        .values({
          year: 2024,
          performanceAccountId: seedPerformanceAccount(db),
          institution: "Fidelity",
          accountLabel: "401k",
          beginningBalance: "1000",
          totalContributions: "0",
          yearlyGainLoss: "100",
          endingBalance: "1100",
          employerContributions: "0",
          fees: "0",
          distributions: "0",
          isActive: true,
          parentCategory: "Retirement",
        })
        .run();
      await caller.performance.finalizeYear({ year: 2024 });
      const { annualRows } = await caller.performance.computeSummary();
      for (const category of ["401k/IRA", "Portfolio"])
        expect(
          annualRows.find((r) => r.year === 2024 && r.category === category)
            ?.lifetimeGains,
        ).toBe(1100);
    });
  });

  it("counts a category only history holds, and carries a closed category's lifetime", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      // 2023: a brokerage, since closed, holds lifetime gains of its own.
      seedClosedYears(db, 2023);
      seedHistory(db, {
        year: 2023,
        category: "Brokerage",
        lifetimeGains: "3000",
      });
      // 2024: an HSA only history holds, and a 401k with account rows.
      seedHistory(db, {
        year: 2024,
        category: "HSA",
        beginningBalance: "20000",
        endingBalance: "20000",
      });
      db.insert(schema.accountPerformance)
        .values({
          year: 2024,
          performanceAccountId: seedPerformanceAccount(db),
          institution: "Fidelity",
          accountLabel: "401k",
          beginningBalance: "100000",
          totalContributions: "0",
          yearlyGainLoss: "500",
          endingBalance: "100500",
          employerContributions: "0",
          fees: "0",
          distributions: "0",
          isActive: true,
          parentCategory: "Retirement",
        })
        .run();
      await caller.performance.finalizeYear({ year: 2024 });
      const { annualRows } = await caller.performance.computeSummary();
      const rows = annualRows.filter((r) => r.year === 2024);
      expect(rows.find((r) => r.category === "Portfolio")).toMatchObject({
        endingBalance: 120500,
        yearlyGainLoss: 500,
        // Last year's Portfolio lifetime (the closed brokerage's 3,000) plus 500.
        lifetimeGains: 3500,
      });
      expect(rows.find((r) => r.category === "HSA")).toMatchObject({
        isFinalized: true,
        endingBalance: 20000,
      });
    });
  });
});

describe("performance.finalizeYear records the year's FI target", () => {
  /** A 2024 account year to finalize, and a Budget of 500 a month. */
  function seedYear(db: Parameters<typeof seedPerformanceAccount>[0]) {
    db.insert(schema.accountPerformance)
      .values({
        year: 2024,
        performanceAccountId: seedPerformanceAccount(db),
        institution: "Example Bank",
        accountLabel: "401k",
        beginningBalance: "1000",
        totalContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: "1000",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
  }
  const yearRow = (db: Parameters<typeof seedPerformanceAccount>[0]) =>
    db
      .select()
      .from(schema.netWorthAnnual)
      .all()
      .find((r) => r.yearEndDate === "2024-12-31");

  it("with no Retirement Profile, records Today's Budget over the default FI rate", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedYear(db);
      seedBudgetItem(db, await seedBudgetProfile(db), { amounts: [500] });
      db.delete(schema.retirementProfiles).run();
      await caller.performance.finalizeYear({ year: 2024 });
      const row = yearRow(db);
      expect([Number(row?.fiTarget), row?.fiSpending]).toEqual([
        150000,
        "todays_budget",
      ]);
    });
  });

  it("over a year's existing row, writes the pair with the active profile's FI rate", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedYear(db);
      seedBudgetItem(db, await seedBudgetProfile(db), { amounts: [500] });
      const profileId = await seedRetirementProfile(db, "Plan B");
      db.update(schema.retirementProfiles)
        .set({ fiRate: "0.05" })
        .where(eq(schema.retirementProfiles.id, profileId))
        .run();
      db.delete(schema.appSettings)
        .where(eq(schema.appSettings.key, SK_ACTIVE_RETIREMENT_PROFILE_ID))
        .run();
      seedAppSetting(db, SK_ACTIVE_RETIREMENT_PROFILE_ID, profileId);
      db.insert(schema.netWorthAnnual)
        .values({
          yearEndDate: "2024-12-31",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        })
        .run();
      await caller.performance.finalizeYear({ year: 2024 });
      const row = yearRow(db);
      expect([Number(row?.fiTarget), row?.fiSpending]).toEqual([
        120000,
        "todays_budget",
      ]);
    });
  });
});

describe("performance.computeSummary lifetime totals", () => {
  it("a closed year's gains carry forward", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const hsa = seedPerformanceAccount(db, {
        institution: "Example HSA",
        accountType: "hsa",
        accountLabel: "HSA",
      });
      seedClosedYears(db, 2024);
      const year = (y: number, gain: string, end: string) =>
        db
          .insert(schema.accountPerformance)
          .values({
            year: y,
            performanceAccountId: hsa,
            institution: "Example HSA",
            accountLabel: "HSA",
            beginningBalance: "1000",
            totalContributions: "0",
            yearlyGainLoss: gain,
            endingBalance: end,
            employerContributions: "0",
            fees: "0",
            distributions: "0",
            isActive: true,
            parentCategory: "Retirement",
          })
          .run();
      year(2024, "100", "1100");
      year(2025, "50", "1150");
      const summary = await caller.performance.computeSummary();
      const hsa2025 = summary.annualRows.find(
        (r) => r.year === 2025 && r.category === "HSA",
      );
      expect(hsa2025?.lifetimeGains).toBe(150);
    });
  });
});

describe("performance.computeSummary Retirement rollup", () => {
  it("has no lifetime of its own; the page's lifetime figures keep the All accounts row's", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      // 2023 is the first year on file, and brings in the lifetime money of the years before it.
      seedClosedYears(db, 2023);
      seedHistory(db, {
        year: 2023,
        category: "401k/IRA",
        beginningBalance: "40000",
        totalContributions: "1000",
        yearlyGainLoss: "100",
        endingBalance: "41100",
        lifetimeGains: "4900",
        lifetimeContributions: "29000",
        lifetimeMatch: "2000",
      });
      const summary = await caller.performance.computeSummary();
      const ret = summary.annualRows.find(
        (r) => r.year === 2023 && r.category === "Retirement",
      );
      expect(ret?.endingBalance).toBe(41100);
      expect(ret?.lifetimeGains).toBeNull();
      expect(ret?.lifetimeContributions).toBeNull();
      expect(ret?.lifetimeMatch).toBeNull();
      // The lifetime cards and Realized vs assumed read the Portfolio rows.
      expect(summary.lifetimeTotals).toMatchObject({
        gains: 5000,
        contributions: 30000,
        match: 2000,
      });
      const portfolio = summary.annualRows.find(
        (r) => r.year === 2023 && r.category === "Portfolio",
      );
      expect(portfolio).toMatchObject({
        lifetimeGains: 5000,
        annualReturnPct: expect.any(Number),
      });
    });
  });
});
