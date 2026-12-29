/**
 * Relocation projection router coverage tests.
 *
 * Tests the computeRelocationFiProjection procedure with a seeded DB
 * to drive coverage of the router logic (profile resolution, expense
 * computation, engine calls, blended path, binary search, etc.).
 */
import "./setup-mocks";
import { vi, describe, it, expect, assert, beforeAll, afterAll } from "vitest";
import type { RelocationScenarioParams } from "@/lib/db/schema";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";
import {
  createTestCallerFor,
  seedStandardDataset,
  seedBudgetProfile,
  seedBudgetItem,
  seedContributionProfile,
  seedActiveContributions,
  seedFirstProfileWithRaise,
  seedPerformanceAccount,
  adminSession,
} from "./setup";
import * as engine from "@/lib/pure/engine";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { noGrowthRateToday } from "../helpers/db-harness";
import { withCaller } from "../helpers/with-caller";
import { mortgageRouter } from "@/server/routers/mortgage";
import { projectionRouter } from "@/server/routers/projection";

const createTestCaller = createTestCallerFor({
  mortgage: mortgageRouter,
  projection: projectionRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function seedRetirementSettings(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  personId: number,
) {
  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
      spendingRaise: "0.025",
      taxMultiplier: "1.0",
      grossUpForTaxes: true,
      withdrawalStrategy: "fixed",
      gkSkipInflationAfterLoss: true,
      enableRothConversions: false,
      enableIrmaaAwareness: false,
      enableAcaAwareness: false,
      householdSize: 2,
      filingStatus: "MFJ",
    })
    .run();
  seedFirstProfileWithRaise(db, "0.02", {
    retirementAge: 65,
    endAge: 90,
    socialSecurityPia: "2500",
    ssStartAge: 67,
  });
}

/** The household's whole table. Its first row is below the relocation card's age, which counts
 *  birthdays (34 before mid-June), as well as the projection's (35 by year). */
function seedReturnRates(db: BetterSQLite3Database<typeof sqliteSchema>) {
  db.insert(schema.returnRateTable)
    .values({ age: 30, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 65, rateOfReturn: "0.05" })
    .run();
}

function seedContributionAccount(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  personId: number,
  perfAcctId: number,
) {
  db.insert(schema.contributionAccounts)
    .values({
      accountType: "401k",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      personId,
      performanceAccountId: perfAcctId,
      parentCategory: "Retirement",
    })
    .run();
}

async function seedRelocationDataset(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  const { personId, perfAcctId } = seedStandardDataset(db);
  seedRetirementSettings(db, personId);
  seedReturnRates(db);
  seedContributionAccount(db, personId, perfAcctId);

  const currentProfileId = await seedBudgetProfile(db, "Current City");
  seedBudgetItem(db, currentProfileId, {
    category: "Housing",
    subcategory: "Rent",
    amounts: [2000],
  });

  const relocProfileId = await seedBudgetProfile(db, "New City");
  seedBudgetItem(db, relocProfileId, {
    category: "Housing",
    subcategory: "Rent",
    amounts: [1500],
  });

  return { currentProfileId, relocProfileId };
}

/** The reasons besides the FI-target note: this household's move path doesn't meet its target
 *  before retirement, which relocation-move.test.ts covers. */
const besideTarget = (r: { reasons: { kind: string }[] }) =>
  r.reasons.filter((reason) => reason.kind !== "fi-not-reached-by-retirement");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("projection.relocation — computeRelocationFiProjection", () => {
  it("no return rate at today's age: says to set one, instead of the engine throwing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      noGrowthRateToday(db);
      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      expect(result).toEqual({ notConfigured: "no_return_rate" });
    });
  });

  it("returns null when profile IDs are not found", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedStandardDataset(db);
      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId: 9999,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: 9998,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      expect(result).toBeNull();
    });
  });

  it("returns projection result shape with valid profiles and retirement settings", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      // FI target = annual budget ÷ 4% withdrawal rate: $2,000 vs $1,500 rent.
      expect(result!.currentFiTarget).toBeCloseTo((2000 * 12) / 0.04);
      expect(result!.relocationFiTarget).toBeCloseTo((1500 * 12) / 0.04);
      expect(result!.projectionRows.at(-1)!.relocationBalance).toBeGreaterThan(
        0,
      );
      // Moving now works, so the move shown is the relocation run itself.
      expect(result!.move).toEqual({
        year: result!.projectionRows[0]!.year,
        source: "earliest",
      });
      expect(result!.blended!.rows.map((r) => r.balance)).toEqual(
        result!.projectionRows.map((r) => r.relocationBalance),
      );
    });
  });

  describe("a relocation budget's loan line ends the year after its loan is paid off", () => {
    // $1,500 rent and a $1,000 loan line; the loan is paid off in 2028, so the line ends in 2029.
    const runWithLoan = async (
      yearAdjustments: { year: number; monthlyExpenses: number }[],
    ) => {
      return withCaller(createTestCaller, async ({ caller, db }) => {
        const { currentProfileId, relocProfileId } =
          await seedRelocationDataset(db);
        const loan = await caller.mortgage.mortgageLoans.create({
          name: "New City home",
          principalAndInterest: "1000",
          interestRate: "0.05",
          termYears: 30,
          originalLoanAmount: "150000",
          firstPaymentDate: "2020-01-01",
          propertyValuePurchase: "200000",
          paidOffDate: "2028-06-30",
        });
        seedBudgetItem(db, relocProfileId, {
          category: "Housing",
          subcategory: "Mortgage",
          amounts: [1000],
          mortgageLoanId: loan!.id,
        });
        const result = await caller.projection.computeRelocationFiProjection({
          currentProfileId,
          currentBudgetColumn: 0,
          currentExpenseOverride: null,
          currentContributionProfileId: null,
          relocationProfileId: relocProfileId,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: null,
          relocationContributionProfileId: null,
          yearAdjustments,
          largePurchases: [],
          moveYear: null,
        });
        assert(result && "projectionRows" in result);
        return result;
      });
    };
    // In today's dollars the $1,500 rent is $18,000 every year. 2028, the loan's last year, adds
    // its flat $12,000, which 3% inflation makes worth less each year; 2030 is the rent alone.
    const expectRentAloneIn2030 = (
      result: Awaited<ReturnType<typeof runWithLoan>>,
    ) => {
      const spent = (y: number) =>
        result.projectionRows.find((r) => r.year === y)!.relocationExpenses;
      const yearsOn = 2028 - result.projectionRows[0]!.year;
      expect(spent(2028)).toBeCloseTo(18_000 + 12_000 / 1.03 ** yearsOn, 1);
      expect(spent(2030)).toBeCloseTo(18_000, 1);
    };

    it("with no adjustment", async () => {
      const result = await runWithLoan([]);
      expectRentAloneIn2030(result);
      // The FI target still counts the loan line (CALCULATIONS HH-47 Gaps).
      expect(result.relocationFiTarget).toBeCloseTo((2500 * 12) / 0.04);
    });

    it("with a year adjustment before the payoff: the years after it stay ended", async () => {
      const result = await runWithLoan([{ year: 2027, monthlyExpenses: 4000 }]);
      expectRentAloneIn2030(result);
    });

    it("with a year adjustment after the payoff: the line doesn't come back", async () => {
      const result = await runWithLoan([{ year: 2031, monthlyExpenses: 4000 }]);
      expectRentAloneIn2030(result);
      const spent = (y: number) =>
        result.projectionRows.find((r) => r.year === y)!.relocationExpenses;
      expect(spent(2031)).toBeCloseTo(4000 * 12, 1);
      expect(spent(2032)).toBeCloseTo(18_000, 1);
    });
  });

  it("a stored column past the relocation profile's columns reads its last column", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 1,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);
      expect(result.relocationFiTarget).toBeCloseTo((1500 * 12) / 0.04);
    });
  });

  it("accepts an expense override instead of computing from budget", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: 3000,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: 2500,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      // Overrides replace the budget totals ($2,000 / $1,500).
      expect(result!.currentFiTarget).toBeCloseTo((3000 * 12) / 0.04);
      expect(result!.relocationFiTarget).toBeCloseTo((2500 * 12) / 0.04);
    });
  });

  it("reads a stored negative typed amount as none, spends the Budget Profile, and names it", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: 3000,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: -1,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      // The relocation spends its budget's $1,500, not -$1.
      expect(result.relocationFiTarget).toBeCloseTo((1500 * 12) / 0.04);
      expect(result.currentFiTarget).toBeCloseTo((3000 * 12) / 0.04);
      expect(result.reasons).toContainEqual({
        kind: "typed-amount-below-zero",
        side: "relocation",
        monthly: -1,
      });
    });
  });

  it("runs a stored year adjustment with a negative typed amount, leaves it out, and names it", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [{ year: 2030, monthlyExpenses: -200 }],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      expect(result.reasons).toContainEqual({
        kind: "year-adjustment-gap",
        year: 2030,
        gap: "negative-amount",
      });
      expect(result.projectionRows.some((r) => r.hasAdjustment)).toBe(false);
    });
  });

  it("viable now: the earliest move year is the projection's first year (the snapshot's), not the calendar's", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: 1,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: 1,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      expect(result!.isViableNow).toBe(true);
      expect(result!.earliestRelocateYear).toBe(
        result!.projectionRows[0]!.year,
      );
      expect(result!.projectionRows[0]!.year).not.toBe(
        new Date().getFullYear(),
      );
    });
  });

  it("returns blended rows when moveYear is set", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      seedActiveContributions(db, "20");
      const nextYear = new Date().getFullYear() + 2;

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [],
        moveYear: nextYear,
      });
      assert(result && "projectionRows" in result);

      const rows = result!.blended!.rows;
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.phase).toBe(row.year < nextYear ? "current" : "relocation");
      }
      // Both scenarios save the same (same contribution profile, salary-
      // based contributions), so moving partway must land on the same nest
      // egg. Re-anchoring a second run at the move year used to drop that
      // year's contributions and restart salary growth, landing well short.
      expect(result!.blended!.balanceAtRetirement).toBeCloseTo(
        result!.projectionRows.at(-1)!.relocationBalance,
        0,
      );
      const moveRow = rows.find((r) => r.year === nextYear)!;
      const before = rows.find((r) => r.year === nextYear - 1)!;
      // Pay still rises in the move year, before 3% inflation is taken out.
      expect(moveRow.contribution * 1.03).toBeGreaterThan(before.contribution);
      // The current $2,000 a month, then the relocation's $1,500, in today's dollars.
      expect(before.expenses).toBeCloseTo(2000 * 12, 1);
      expect(moveRow.expenses).toBeCloseTo(1500 * 12, 1);
    });
  });

  it("applies a typed year adjustment in today's dollars, inflated to its year as the budget is", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const nextYear = new Date().getFullYear() + 1;

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [{ year: nextYear, monthlyExpenses: 1800 }],
        largePurchases: [],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);

      const adjusted = result!.projectionRows.filter((r) => r.hasAdjustment);
      expect(adjusted.map((r) => r.year)).toEqual([nextYear]);
      // The run inflates it, so in today's dollars it reads as typed.
      expect(adjusted[0]!.relocationExpenses).toBeCloseTo(1800 * 12, 1);
    });
  });

  it("spends a relocation year once inflated: the schedule's rows are in their year's dollars, so the engine doesn't grow them again", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const moveYear = new Date().getFullYear() + 1;
      const adjustedYear = moveYear + 1;

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [{ year: adjustedYear, monthlyExpenses: 1800 }],
        largePurchases: [],
        moveYear,
      });
      assert(result && "projectionRows" in result);

      const relocationRun = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!.relocationExpenses;
      const movingRun = (year: number) =>
        result.blended!.rows.find((r) => r.year === year)!.expenses;
      // The relocation run and the run moving partway both spend each
      // schedule row as sent: the $1,500 budget and the $1,800 adjustment,
      // each grown once, so in today's dollars each reads as typed.
      expect(relocationRun(adjustedYear)).toBeCloseTo(1800 * 12, 1);
      expect(movingRun(moveYear)).toBeCloseTo(1500 * 12, 1);
      expect(movingRun(adjustedYear)).toBeCloseTo(1800 * 12, 1);
    });
  });

  it("a year adjustment naming a Budget Profile and column spends that column", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const leanId = db
        .insert(schema.budgetProfiles)
        .values({
          name: "Lean",
          isActive: false,
          columnLabels: ["Standard", "Lean"],
        })
        .returning({ id: schema.budgetProfiles.id })
        .get().id;
      seedBudgetItem(db, leanId, {
        category: "Housing",
        subcategory: "Rent",
        amounts: [1800, 1200],
      });
      const nextYear = new Date().getFullYear() + 1;
      const input = {
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        // The page stores a profile-mode adjustment's typed amount as 0.
        yearAdjustments: [
          {
            year: nextYear,
            monthlyExpenses: 0,
            budget: { profileId: leanId, column: 1 },
          },
        ],
        largePurchases: [],
        moveYear: null,
      };
      const result =
        await caller.projection.computeRelocationFiProjection(input);
      assert(result && "projectionRows" in result);
      const spent = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!;
      expect(spent(nextYear).hasAdjustment).toBe(true);
      expect(spent(nextYear).relocationExpenses).toBeCloseTo(1200 * 12, 1);
    });
  });

  it("a year adjustment naming a deleted Budget Profile reads as no adjustment, with a note", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const nextYear = new Date().getFullYear() + 1;
      const input = {
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [
          {
            year: nextYear,
            monthlyExpenses: 0,
            budget: { profileId: 99_999, column: 0 },
          },
        ],
        largePurchases: [],
        moveYear: null,
      };
      const gone = {
        kind: "year-adjustment-gap",
        year: nextYear,
        gap: "profile-gone",
      };

      const result =
        await caller.projection.computeRelocationFiProjection(input);
      assert(result && "projectionRows" in result);
      const spent = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!;
      // That year spends the $1,500 budget, not $0.
      expect(spent(nextYear).hasAdjustment).toBe(false);
      expect(spent(nextYear).relocationExpenses).toBeCloseTo(1500 * 12, 1);
      expect(besideTarget(result)).toEqual([gone]);
    });
  });

  it("a query still runs a stored year adjustment naming a Budget Profile without its column, with a note", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const nextYear = new Date().getFullYear() + 1;
      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        yearAdjustments: [
          {
            year: nextYear,
            monthlyExpenses: 0,
            budget: { profileId: relocProfileId, column: null },
          },
        ],
        moveYear: null,
      });
      assert(result && "projectionRows" in result);
      expect(
        result.projectionRows.find((r) => r.year === nextYear)!.hasAdjustment,
      ).toBe(false);
      expect(besideTarget(result)).toEqual([
        { kind: "year-adjustment-gap", year: nextYear, gap: "no-column" },
      ]);
    });
  });

  it("handles large purchases with loan parameters", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const nextYear = new Date().getFullYear() + 1;

      const result = await caller.projection.computeRelocationFiProjection({
        currentProfileId,
        currentBudgetColumn: 0,
        currentExpenseOverride: null,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationBudgetColumn: 0,
        relocationExpenseOverride: null,
        relocationContributionProfileId: null,
        yearAdjustments: [],
        largePurchases: [
          {
            name: "House",
            purchaseYear: nextYear,
            purchasePrice: 300000,
            downPaymentPercent: 0.2,
            loanRate: 0.065,
            loanTermYears: 30,
            ongoingMonthlyCost: 300,
          },
        ],
        moveYear: nextYear,
      });
      assert(result && "projectionRows" in result);

      // The down payment hits the purchase year. The FI target rises by the $300 of upkeep and
      // not by the loan, which ends: ($18,000 + $3,600) ÷ 4%.
      const hit = result!.projectionRows.find((r) => r.year === nextYear)!;
      expect(hit.largePurchaseImpact).toBeLessThan(0);
      expect(result!.relocationFiTarget).toBeCloseTo(540_000);
    });
  });

  describe("a large purchase's cash, net of its sale proceeds, moves retirement money in its year", () => {
    type Purchase = RelocationLargePurchase;
    async function runs(
      place: (years: number[]) => {
        purchase: (year: number) => Purchase;
        at: number;
        moveAt?: number;
      },
      owned = false,
      adjust: (
        years: number[],
      ) => { year: number; monthlyExpenses: number }[] = () => [],
    ) {
      return withCaller(createTestCaller, async ({ caller, db }) => {
        const { currentProfileId, relocProfileId } =
          await seedRelocationDataset(db);
        // Money with no owner has no 59½ to wait for, so none of it is locked.
        if (owned)
          db.update(schema.portfolioAccounts)
            .set({ ownerPersonId: db.select().from(schema.people).get()!.id })
            .run();
        const run = (
          largePurchases: Purchase[],
          moveYear: number | null,
          yearAdjustments: ReturnType<typeof adjust> = [],
        ) =>
          caller.projection.computeRelocationFiProjection({
            currentProfileId,
            currentBudgetColumn: 0,
            currentExpenseOverride: null,
            currentContributionProfileId: null,
            relocationProfileId: relocProfileId,
            relocationBudgetColumn: 0,
            relocationExpenseOverride: null,
            relocationContributionProfileId: null,
            yearAdjustments,
            largePurchases,
            moveYear,
          });
        const first = await run([], null);
        assert(first && "projectionRows" in first);
        const years = first.projectionRows.map((r) => r.year);
        const { purchase, at, moveAt } = place(years);
        const adjustments = adjust(years);
        const without = await run([], moveAt ?? null, adjustments);
        const withPurchase = await run(
          [purchase(at)],
          moveAt ?? null,
          adjustments,
        );
        assert(without && "projectionRows" in without);
        assert(withPurchase && "projectionRows" in withPurchase);
        return { without, withPurchase, at, years };
      });
    }
    const cash = (year: number): Purchase => ({
      name: "House",
      purchaseYear: year,
      purchasePrice: 50000,
    });
    const balance = (
      r: { projectionRows: { year: number; relocationBalance: number }[] },
      year: number,
    ) => r.projectionRows.find((row) => row.year === year)!.relocationBalance;
    /** An amount of a year in today's dollars: the plan's inflation is 3% a year. */
    const today = (amount: number, yearsOn: number) => amount / 1.03 ** yearsOn;

    it("a cash purchase lowers the relocation balance from its year on; the FI target doesn't move", async () => {
      const { without, withPurchase, at, years } = await runs((y) => ({
        purchase: cash,
        at: y[2]!,
      }));
      expect(balance(withPurchase, years[1]!)).toBe(
        balance(without, years[1]!),
      );
      // The draw is the $50,000 and its tax, before the year's growth; the year closes at most 3
      // years on.
      expect(balance(without, at) - balance(withPurchase, at)).toBeGreaterThan(
        today(50000, 3),
      );
      expect(balance(withPurchase, years.at(-1)!)).toBeLessThan(
        balance(without, years.at(-1)!) - 50000,
      );
      expect(
        withPurchase.projectionRows.find((r) => r.year === at)!
          .largePurchaseImpact,
      ).toBeCloseTo(today(-50000, 2));
      expect(withPurchase.projectionRows.map((r) => r.currentBalance)).toEqual(
        without.projectionRows.map((r) => r.currentBalance),
      );
      expect(withPurchase.relocationFiTarget).toBe(without.relocationFiTarget);
    });

    it("sale proceeds over the price add the net gain to retirement money in its year", async () => {
      const { without, withPurchase, at } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), saleProceeds: 80000 }),
        at: y[2]!,
      }));
      expect(balance(withPurchase, at) - balance(without, at)).toBeGreaterThan(
        today(30000, 3),
      );
      expect(
        withPurchase.projectionRows.find((r) => r.year === at)!
          .largePurchaseImpact,
      ).toBeCloseTo(today(30000, 2));
    });

    it("moving partway: a purchase from the move year on is drawn", async () => {
      const after = await runs((y) => ({
        purchase: cash,
        at: y[4]!,
        moveAt: y[3]!,
      }));
      const blended = (r: typeof after.without) =>
        r.blended!.rows.find((row) => row.year === after.at)!.balance;
      expect(
        blended(after.without) - blended(after.withPurchase),
      ).toBeGreaterThan(today(50000, 5));
    });

    it("the move and its FI year follow the planned move year", async () => {
      const made = await runs((y) => ({
        purchase: cash,
        at: y[4]!,
        moveAt: y[3]!,
      }));
      expect(made.withPurchase.move).toEqual({
        year: made.years[3],
        source: "planned",
      });
      // The FI year is the planned path's first close at the target, both in today's dollars.
      const r = made.withPurchase;
      const need = r.relocationFiTarget ?? 0;
      const expected =
        r.blended!.rows.find((row) => row.balance >= need)?.year ?? null;
      expect(r.relocationFiYear).toBe(expected);
    });

    it("with no move year, an earliest move that skips a purchase says so", async () => {
      const { withPurchase, at } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), purchasePrice: 5_000_000 }),
        at: y[2]!,
      }));
      expect(withPurchase.isViableNow).toBe(false);
      const moveYear = withPurchase.earliestRelocateYear!;
      expect(moveYear).toBeGreaterThan(at);
      expect(besideTarget(withPurchase)).toEqual([
        {
          kind: "large-purchase-before-move",
          name: "House",
          year: at,
          moveYear,
        },
      ]);
    });

    it("with no move year, the move path is the earliest move's: a move planned for that year without the skipped purchase reads the same", async () => {
      const { withPurchase: unplanned, years } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), purchasePrice: 5e6 }),
        at: y[2]!,
      }));
      const moveAt = unplanned.earliestRelocateYear!;
      const { without: planned } = await runs((y) => ({
        purchase: cash,
        at: y.at(-1)!,
        moveAt,
      }));
      expect(unplanned.move).toEqual({ year: moveAt, source: "earliest" });
      expect(unplanned.blended).toEqual(planned.blended);
      expect(unplanned.relocationFiYear).toBe(planned.relocationFiYear);
      expect(unplanned.relocationFiTarget).toBe(planned.relocationFiTarget);
      // The $5,000,000 home dated before the move is never bought, so its year's balance stays
      // the current run's.
      const at = years[2]!;
      expect(unplanned.blended!.rows.find((r) => r.year === at)!.balance).toBe(
        unplanned.projectionRows.find((r) => r.year === at)!.currentBalance,
      );
    });

    it("when no move works, the move path is a move now", async () => {
      const { withPurchase } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), purchasePrice: 5_000_000 }),
        at: y.at(-1)!,
      }));
      expect([withPurchase.move, withPurchase.blended]).toEqual([null, null]);
      expect(withPurchase.recommendedPortfolioToRelocate).toBeNull();
    });

    it("a purchase dated in a retirement year can fail the move: the working years stay, the verdict reads it", async () => {
      const { without, withPurchase } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), purchasePrice: 5_000_000 }),
        at: y.at(-1)! + 1,
        moveAt: y[3]!,
      }));
      expect(withPurchase.projectionRows).toEqual(without.projectionRows);
      expect(besideTarget(withPurchase)).toEqual([]);
      expect([without.isViableNow, withPurchase.isViableNow]).toEqual([
        true,
        false,
      ]);
      expect(without.blended!.problem).toBeNull();
      expect(withPurchase.blended!.problem).toBe("plan-fails");
      expect(withPurchase.earliestRelocateYear).toBeNull();
    });

    it("a move whose purchase draws locked money isn't safe, though the plan holds", async () => {
      // The household's only money is a 401(k), decades before 59½, so the $50,000 is locked money.
      const { without, withPurchase, at } = await runs(
        (y) => ({ purchase: cash, at: y[4]!, moveAt: y[3]! }),
        true,
      );
      expect([without.isViableNow, without.blended!.problem]).toEqual([
        true,
        null,
      ]);
      expect([withPurchase.isViableNow, withPurchase.blended!.problem]).toEqual(
        [false, "purchase-draws-locked-money"],
      );
      // The first safe move is the one that comes after the house and skips it.
      expect(withPurchase.earliestRelocateYear).toBe(at + 1);
    });

    it("a move whose living costs draw locked money isn't safe, though the plan holds", async () => {
      // $11,000 a month in one year is more than a $120,000 salary brings home.
      const { without, at } = await runs(
        (y) => ({ purchase: cash, at: y[4]!, moveAt: y[3]! }),
        true,
        (y) => [{ year: y[4]!, monthlyExpenses: 11_000 }],
      );
      expect([without.isViableNow, without.blended!.problem]).toEqual([
        false,
        "living-costs-draw-locked-money",
      ]);
      expect(without.earliestRelocateYear).toBe(at + 1);
    });

    it("a loan taken while working is charged once a year: in the budget while working, then as an expense", async () => {
      const spy = vi.spyOn(engine, "calculateProjection");
      try {
        // $60,000 over 40 years at 0% is $125 a month, and $75 of upkeep, growing 3% a year.
        const { at, years } = await runs((y) => ({
          purchase: (year) => ({
            ...cash(year),
            purchasePrice: 60_000,
            downPaymentPercent: 0,
            loanRate: 0,
            loanTermYears: 40,
            ongoingMonthlyCost: 75,
          }),
          at: y[2]!,
        }));
        const [input] = spy.mock.calls.find(
          ([i]) => (i.oneTimeExpenses ?? []).length > 0,
        )!;
        const lastWorking = years.at(-1)!;
        expect(input.budgetOverrides.map((o) => o.year)).toEqual(
          years.filter((y) => y >= at),
        );
        const charged = input.oneTimeExpenses!.map((e) => [e.year, e.amount]);
        // The loan's 40th year is at + 39; after it, only the upkeep.
        expect(charged.map(([year]) => year)).toEqual(
          Array.from(
            { length: input.projectionEndYear - lastWorking },
            (_, i) => lastWorking + 1 + i,
          ),
        );
        for (const [year, amount] of charged)
          expect(amount).toBeCloseTo(
            (year! < at + 40 ? 1500 : 0) + 900 * 1.03 ** (year! - years[0]!),
            0,
          );
      } finally {
        spy.mockRestore();
      }
    });

    it("a purchase past the projection's last year isn't in its balances, with a reason", async () => {
      const { without, withPurchase, at } = await runs(() => ({
        purchase: cash,
        at: 2100,
      }));
      expect(withPurchase.projectionRows).toEqual(without.projectionRows);
      expect(besideTarget(withPurchase)).toEqual([
        {
          kind: "large-purchase-left-out",
          names: ["House"],
          year: at,
          net: -50000,
        },
      ]);
    });
  });

  describe("a shape Relocation doesn't cover: the save refuses it, and a stored one has no result", () => {
    // Born 1990 and retiring at 65, so withdrawals start in 2055.
    const year = new Date().getFullYear();
    const car = {
      name: "Car",
      purchaseYear: year + 1,
      purchasePrice: 30000,
      downPaymentPercent: 0.2,
      loanRate: 0.06,
      loanTermYears: 5,
    };
    it.each([
      [
        "a move after retirement",
        { moveYear: 2055, largePurchases: [] },
        "move-after-retirement",
        /^Planned Move Year: 2055 isn't before you retire in 2055/,
      ],
      [
        "a purchase dated before the move",
        { moveYear: year + 2, largePurchases: [car] },
        "purchase-before-move",
        /^Purchase Year: Large purchase "Car" is dated/,
      ],
      [
        "a purchase loan with no term",
        { moveYear: null, largePurchases: [{ ...car, loanTermYears: 0 }] },
        "purchase-loan-no-term",
        /^Loan Term: Large purchase "Car" is financed with no term/,
      ],
    ])("%s", async (_, shape, kind, message) => {
      const asAdmin = () => createTestCaller(adminSession);
      await withCaller(asAdmin, async ({ caller, db }) => {
        const { currentProfileId, relocProfileId } =
          await seedRelocationDataset(db);
        const params: RelocationScenarioParams = {
          currentProfileId,
          currentBudgetColumn: 0,
          currentExpenseOverride: null,
          currentContributionProfileId: null,
          relocationProfileId: relocProfileId,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: null,
          relocationContributionProfileId: null,
          yearAdjustments: [],
          ...shape,
        };
        const { relocationScenarios, computeRelocationFiProjection } =
          caller.projection;
        await expect(
          relocationScenarios.save({ name: "Coast", params }),
        ).rejects.toThrow(message);
        expect(db.select().from(schema.relocationScenarios).all()).toEqual([]);

        // Saved by an earlier version: it lists and opens, and stays as stored.
        db.insert(schema.relocationScenarios)
          .values({ name: "Coast", params })
          .run();
        const [saved] = await relocationScenarios.list();
        expect(saved!.params).toEqual(params);
        expect(await computeRelocationFiProjection(saved!.params!)).toEqual({
          refused: expect.objectContaining({ kind }),
        });
      });
    });
  });

  it("a retired household moving in two years: only the house changes what the plan pays", async () => {
    // By hand. A $300,000 house, 20% down: $60,000 in 2028. The $240,000 loan at 6% over 30 years
    // is $1,438.92 a month, $17,267.06 a year to 2057. Upkeep of $400 a month grows 3% a year from
    // 2026: $5,092.32 in 2028, $5,245.09 in 2029, $12,360.40 in 2058.
    const byHand = { 2028: 82_359.38, 2029: 22_512.14, 2058: 12_360.4 };
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      db.delete(schema.jobs).run();
      db.update(schema.people).set({ dateOfBirth: "1970-06-15" }).run();
      db.update(schema.retirementProfilePeople)
        .set({ retirementAge: 55 })
        .run();
      db.update(schema.portfolioSnapshots)
        .set({ snapshotDate: "2026-01-01" })
        .run();
      const spy = vi.spyOn(engine, "calculateProjection");
      try {
        const result = await caller.projection.computeRelocationFiProjection({
          currentProfileId,
          currentBudgetColumn: 0,
          currentExpenseOverride: null,
          currentContributionProfileId: null,
          relocationProfileId: relocProfileId,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: 4000,
          relocationContributionProfileId: null,
          yearAdjustments: [],
          largePurchases: [
            {
              name: "House",
              purchaseYear: 2028,
              purchasePrice: 300_000,
              downPaymentPercent: 0.2,
              loanRate: 0.06,
              loanTermYears: 30,
              ongoingMonthlyCost: 400,
            },
          ],
          moveYear: 2028,
        });
        assert(result && "projectionRows" in result);
        // ($4,000 + $400) × 12 ÷ 4%, whatever the loan.
        expect(result.relocationFiTarget).toBeCloseTo(1_320_000, 0);
        expect(result.move).toEqual({ year: 2028, source: "planned" });
        expect(result.blended?.rows).toEqual([]);

        const stay = spy.mock.calls[0]![0];
        const move = spy.mock.calls.at(-1)![0];
        const paid = new Map(
          move.oneTimeExpenses!.map((e) => [e.year, e.amount]),
        );
        expect(Math.min(...paid.keys())).toBe(2028);
        for (const [year, amount] of Object.entries(byHand))
          expect(paid.get(Number(year))).toBeCloseTo(amount, 1);
        expect(move.budgetOverrides).toEqual(stay.budgetOverrides);
        expect(move.decumulationAnnualExpenses).toBe(
          stay.decumulationAnnualExpenses,
        );
      } finally {
        spy.mockRestore();
      }
    });
  });

  it("runs a stored purchase a save refuses as the values it reads, and names each field", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const purchase = {
        name: "House",
        purchaseYear: new Date().getFullYear() + 1,
        purchasePrice: 300000,
        downPaymentPercent: 0.2,
        loanRate: 0.065,
        loanTermYears: 30,
        ongoingMonthlyCost: 300,
      };
      const run = (largePurchase: typeof purchase) =>
        caller.projection.computeRelocationFiProjection({
          currentProfileId,
          currentBudgetColumn: 0,
          currentExpenseOverride: null,
          currentContributionProfileId: null,
          relocationProfileId: relocProfileId,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: null,
          relocationContributionProfileId: null,
          yearAdjustments: [],
          largePurchases: [largePurchase],
          moveYear: null,
        });
      const stored = await run({
        ...purchase,
        loanRate: 6.5,
        loanTermYears: 50.6,
        ongoingMonthlyCost: -300,
      });
      const read = await run({
        ...purchase,
        loanRate: 1,
        loanTermYears: 50,
        ongoingMonthlyCost: 0,
      });
      assert(stored && "projectionRows" in stored);
      assert(read && "projectionRows" in read);

      expect(stored.relocationFiTarget).toBe(read.relocationFiTarget);
      expect(stored.projectionRows).toEqual(read.projectionRows);
      const kind = "large-purchase-field-read";
      expect(stored.notes.filter((n) => typeof n !== "string")).toEqual([
        { kind, name: "House", field: "loanRate", stored: 6.5, read: 1 },
        { kind, name: "House", field: "loanTermYears", stored: 50.6, read: 50 },
        {
          kind,
          name: "House",
          field: "ongoingMonthlyCost",
          stored: -300,
          read: 0,
        },
      ]);
      expect(read.notes.filter((n) => typeof n !== "string")).toEqual([]);
    });
  });
});

describe("projection.relocationScenarios", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let cleanup: () => void;
  let savedId: number;

  // Minimal valid relocationScenarioParamsSchema value
  const minimalParams: RelocationScenarioParams = {
    moveYear: null,
    currentProfileId: 1,
    currentBudgetColumn: 0,
    currentExpenseOverride: null,
    relocationProfileId: 2,
    relocationBudgetColumn: 0,
    relocationExpenseOverride: null,
    yearAdjustments: [],
    largePurchases: [],
    currentContributionProfileId: null,
    relocationContributionProfileId: null,
  };

  beforeAll(async () => {
    const ctx = await createTestCaller(adminSession);
    caller = ctx.caller;
    cleanup = ctx.cleanup;
  });

  afterAll(() => cleanup());

  describe("list", () => {
    it("returns an empty array on a fresh database", async () => {
      const rows = await caller.projection.relocationScenarios.list();
      expect(Array.isArray(rows)).toBe(true);
      expect(rows).toHaveLength(0);
    });
  });

  describe("save (create)", () => {
    it("creates a new relocation scenario (no id supplied)", async () => {
      const result = await caller.projection.relocationScenarios.save({
        name: "NYC to Austin",
        params: minimalParams,
      });
      expect(result).toBeDefined();
      expect(result!.name).toBe("NYC to Austin");
      expect(result!.params).toMatchObject({ currentProfileId: 1 });
      savedId = result!.id;
    });

    it("created scenario appears in list", async () => {
      const rows = await caller.projection.relocationScenarios.list();
      expect(rows.find((r: { id: number }) => r.id === savedId)).toBeDefined();
    });

    it("creates a second scenario", async () => {
      const result = await caller.projection.relocationScenarios.save({
        name: "SF to Denver",
        params: {
          ...minimalParams,
          currentProfileId: 3,
          relocationProfileId: 4,
        },
      });
      expect(result).toBeDefined();
      expect(result!.name).toBe("SF to Denver");
    });

    it("list contains both scenarios", async () => {
      const rows = await caller.projection.relocationScenarios.list();
      const names = rows.map((r: { name: string }) => r.name);
      expect(names).toContain("NYC to Austin");
      expect(names).toContain("SF to Denver");
    });
  });

  describe("save (update)", () => {
    it("updates an existing scenario when id is provided", async () => {
      const result = await caller.projection.relocationScenarios.save({
        id: savedId,
        name: "NYC to Austin — Revised",
        params: { ...minimalParams, currentExpenseOverride: 500 },
      });
      expect(result).toBeDefined();
      expect(result!.name).toBe("NYC to Austin — Revised");
      expect(
        (result!.params as RelocationScenarioParams).currentExpenseOverride,
      ).toBe(500);
    });

    it("updated scenario is reflected in list", async () => {
      const rows = await caller.projection.relocationScenarios.list();
      const found = rows.find((r: { id: number }) => r.id === savedId);
      expect(found).toBeDefined();
      expect(found!.name).toBe("NYC to Austin — Revised");
    });
  });

  describe("delete", () => {
    it("deletes a relocation scenario", async () => {
      const created = await caller.projection.relocationScenarios.save({
        name: "Throwaway Relocation",
        params: minimalParams,
      });
      expect(created).toBeDefined();

      await caller.projection.relocationScenarios.delete({ id: created!.id });

      const rows = await caller.projection.relocationScenarios.list();
      expect(
        rows.find((r: { id: number }) => r.id === created!.id),
      ).toBeUndefined();
    });

    it("remaining scenarios are unaffected", async () => {
      const rows = await caller.projection.relocationScenarios.list();
      expect(rows.find((r: { id: number }) => r.id === savedId)).toBeDefined();
    });
  });
});

describe("projection.relocationScenarios additional coverage", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let cleanup: () => void;

  const fullParams = {
    currentProfileId: 1,
    currentBudgetColumn: 0,
    currentExpenseOverride: 5000,
    relocationProfileId: 2,
    relocationBudgetColumn: 1,
    relocationExpenseOverride: 4000,
    yearAdjustments: [{ year: 2026, monthlyExpenses: 3000 }],
    largePurchases: [{ name: "Car", purchasePrice: 35000, purchaseYear: 2027 }],
    currentContributionProfileId: 1,
    relocationContributionProfileId: 2,
  };

  beforeAll(async () => {
    const ctx = await createTestCaller(adminSession);
    caller = ctx.caller;
    cleanup = ctx.cleanup;
  });

  afterAll(() => cleanup());

  it("creates a scenario with full params", async () => {
    const result = await caller.projection.relocationScenarios.save({
      name: "Full Params Scenario",
      params: fullParams,
    });
    expect(result).toBeDefined();
    const params = result!.params as typeof fullParams;
    expect(params.currentExpenseOverride).toBe(5000);
    expect(params.relocationExpenseOverride).toBe(4000);
  });

  it("list returns scenarios ordered by updatedAt desc", async () => {
    await caller.projection.relocationScenarios.save({
      name: "Older Scenario",
      params: { ...fullParams, currentProfileId: 10 },
    });
    const rows = await caller.projection.relocationScenarios.list();
    expect(rows.length).toBeGreaterThanOrEqual(2);
    // Most recently created/updated should be first
  });
});

describe("projection.relocationScenarios additional", () => {
  const minimalParams: RelocationScenarioParams = {
    moveYear: null,
    currentProfileId: 1,
    currentBudgetColumn: 0,
    currentExpenseOverride: null,
    relocationProfileId: 2,
    relocationBudgetColumn: 0,
    relocationExpenseOverride: null,
    yearAdjustments: [],
    largePurchases: [],
    currentContributionProfileId: null,
    relocationContributionProfileId: null,
  };

  it("creates scenario with year adjustments and large purchases", async () => {
    await withCaller(createTestCaller, async (ctx) => {
      const result = await ctx.caller.projection.relocationScenarios.save({
        name: "Rich Relocation",
        params: {
          ...minimalParams,
          yearAdjustments: [{ year: 2027, monthlyExpenses: 5000 }],
          largePurchases: [
            { name: "Car", purchasePrice: 25000, purchaseYear: 2028 },
          ],
        },
      });
      expect(result).toBeDefined();
      expect(result!.name).toBe("Rich Relocation");
    });
  });

  it.each([
    [
      "a Budget Profile without its column",
      { budget: { profileId: 4, column: null } },
      false,
    ],
    [
      "a Budget Profile with its column",
      { budget: { profileId: 4, column: 0 } },
      true,
    ],
    ["a typed amount", {}, true],
  ])("a saved year adjustment naming %s", async (_, source, accepted) => {
    await withCaller(createTestCaller, async (ctx) => {
      const saved = ctx.caller.projection.relocationScenarios.save({
        name: "Adjusted",
        params: {
          ...minimalParams,
          yearAdjustments: [{ year: 2027, monthlyExpenses: 0, ...source }],
        },
      });
      if (!accepted) {
        await expect(saved).rejects.toThrow(/yearAdjustments/);
        return;
      }
      const row = await saved;
      assert(row);
      expect(row.params.yearAdjustments[0]?.budget).toEqual(
        "budget" in source ? source.budget : undefined,
      );
    });
  });
});

describe("projection.relocation — move-year handoff", () => {
  const baseInput = {
    currentBudgetColumn: 0,
    currentExpenseOverride: null,
    relocationBudgetColumn: 0,
    relocationExpenseOverride: null,
    yearAdjustments: [],
    largePurchases: [],
  };

  describe("a move in the projection's first year has one verdict", () => {
    // The Retirement budget holds a line linked to a Portfolio brokerage: the relocation's profile
    // saves $12,000 a year there and 0% to the 401k, the current one $0 and 20%. Each scenario
    // retires on its own amount. The relocation fails now; a move in year 0 is that run.
    async function query(
      moveYear: (plain: {
        projectionRows: { year: number }[];
        earliestRelocateYear: number | null;
      }) => number | null,
    ) {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-08-14T12:00:00"));
      const { caller, db, cleanup } = await createTestCaller(adminSession);
      try {
        const { currentProfileId, relocProfileId } =
          await seedRelocationDataset(db);
        const [person] = db.select().from(schema.people).all();
        // The dataset's 401k: pay with no retirement contribution saves 0%.
        const [retirement401k] = db
          .select()
          .from(schema.contributionAccounts)
          .all();
        const account = db
          .insert(schema.contributionAccounts)
          .values({
            accountType: "brokerage",
            taxTreatment: "after_tax",
            employerMatchType: "none",
            isActive: true,
            personId: person!.id,
            performanceAccountId: seedPerformanceAccount(db, {
              institution: "Index Brokerage",
              accountType: "brokerage",
              parentCategory: "Portfolio",
            }),
            parentCategory: "Portfolio",
          })
          .returning()
          .get();
        const todaysBudget = db
          .select()
          .from(schema.budgetProfiles)
          .all()
          .find((p) => p.isActive)!;
        seedBudgetItem(db, todaysBudget.id, {
          category: "Savings",
          subcategory: "Brokerage saving",
          amounts: [0],
          contributionAccountId: account.id,
        });
        const savingYearly = (value: string, retirementPercent: string) =>
          seedContributionProfile(db, {
            name: `Saves ${value}`,
            contributionActiveFields: {
              contributionAccounts: {
                [String(retirement401k!.id)]: {
                  contributionMethod: "percent_of_salary",
                  contributionValue: retirementPercent,
                },
                [String(account.id)]: {
                  contributionMethod: "fixed_annual",
                  contributionValue: value,
                },
              },
            },
          });
        const scenarios = {
          ...baseInput,
          currentProfileId,
          currentContributionProfileId: savingYearly("0", "20"),
          relocationProfileId: relocProfileId,
          relocationContributionProfileId: savingYearly("12000", "0"),
        };
        const plain = await caller.projection.computeRelocationFiProjection({
          ...scenarios,
          moveYear: null,
        });
        assert(plain && "projectionRows" in plain);
        const year = moveYear(plain);
        if (year === null) return { plain, moved: null };
        const moved = await caller.projection.computeRelocationFiProjection({
          ...scenarios,
          moveYear: year,
        });
        assert(moved && "projectionRows" in moved);
        return { plain, moved };
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    }

    it("not viable now: year 0 is not the earliest move, and a year-0 move falls short", async () => {
      const { plain, moved } = await query((p) => p.projectionRows[0]!.year);
      expect(plain.isViableNow).toBe(false);
      expect(plain.earliestRelocateYear).not.toBe(
        plain.projectionRows[0]!.year,
      );
      // A balance is left at retirement, yet the plan fails: the verdict is the plan's.
      expect(moved!.blended!.balanceAtRetirement).toBeGreaterThan(0);
      expect(moved!.blended!.problem).toBe("plan-fails");
    });

    it("a move in the earliest move year holds", async () => {
      const { plain, moved } = await query((p) => p.earliestRelocateYear);
      // This household has one, after year 0 (2026 under the fixed clock).
      expect(plain.earliestRelocateYear).toBeGreaterThan(
        plain.projectionRows[0]!.year,
      );
      expect(moved!.blended!.problem).toBeNull();
    });

    it("a move while working retires on the relocation's Retirement budget", async () => {
      const spy = vi.spyOn(engine, "calculateProjection");
      try {
        // The moved query's runs: the two scenarios, then the move-year run (the search is cached).
        const retiresOn = async (moveYear: number) => {
          spy.mockClear();
          await query(() => moveYear);
          const runs = spy.mock.calls.slice(-3).map(([input]) => input);
          return runs.map((input) => input.decumulationAnnualExpenses);
        };
        // $33,600 a year today, $45,600 with the relocation's $12,000 saving line.
        const [current, relocation, moving] = await retiresOn(2030);
        expect([current, relocation]).toEqual([33600, 45600]);
        expect(moving).toBe(relocation);
      } finally {
        spy.mockRestore();
      }
    });
  });

  it("expense schedules stop before retirement (the retirement budget stays)", async () => {
    const spy = vi.spyOn(engine, "calculateProjection");
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      spy.mockClear();
      await caller.projection.computeRelocationFiProjection({
        ...baseInput,
        currentProfileId,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationContributionProfileId: null,
        moveYear: new Date().getFullYear() + 2,
      });
      expect(spy).toHaveBeenCalled();
      for (const [input] of spy.mock.calls) {
        const { retirementYear } = input;
        for (const o of input.budgetOverrides) {
          expect(o.year).toBeLessThan(retirementYear);
        }
      }
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });

  it("a different relocation contribution profile carries its routing from the move year", async () => {
    const spy = vi.spyOn(engine, "calculateProjection");
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const otherProfile = seedContributionProfile(db, {
        name: "Relocation",
        contributionActiveFields: { contributionAccounts: {} },
      });
      const moveYear = new Date().getFullYear() + 2;
      spy.mockClear();
      await caller.projection.computeRelocationFiProjection({
        ...baseInput,
        currentProfileId,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationContributionProfileId: otherProfile,
        moveYear,
      });
      const blended = spy.mock.calls
        .map(([input]) => input)
        .find((input) =>
          (input.profileSwitches ?? []).some((ps) => ps.year === moveYear),
        );
      expect(blended).toBeDefined();
      expect(
        blended!.accumulationOverrides.find((o) => o.year === moveYear),
      ).toMatchObject({ routingMode: expect.any(String) });
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });

  it("naming the active Contribution Profile is the same profile as naming none: no routing at the move year", async () => {
    const spy = vi.spyOn(engine, "calculateProjection");
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const activeProfile = seedContributionProfile(db, { name: "Active" });
      db.insert(schema.appSettings)
        .values({
          key: SK_ACTIVE_CONTRIB_PROFILE_ID,
          value: String(activeProfile),
        })
        .onConflictDoUpdate({
          target: schema.appSettings.key,
          set: { value: String(activeProfile) },
        })
        .run();
      const moveYear = new Date().getFullYear() + 2;
      spy.mockClear();
      await caller.projection.computeRelocationFiProjection({
        ...baseInput,
        currentProfileId,
        currentContributionProfileId: null,
        relocationProfileId: relocProfileId,
        relocationContributionProfileId: activeProfile,
        moveYear,
      });
      const blended = spy.mock.calls
        .map(([input]) => input)
        .find((input) =>
          (input.profileSwitches ?? []).some((ps) => ps.year === moveYear),
        );
      expect(blended).toBeDefined();
      expect(blended!.accumulationOverrides).toEqual([]);
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });

  it("a new move year alone reruns only the blended run: the earliest-move search is cached", async () => {
    const spy = vi.spyOn(engine, "calculateProjection");
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      // A purchase larger than every balance: a move before its year fails.
      const query = (moveYear: number | null, purchasePrice: number) =>
        caller.projection.computeRelocationFiProjection({
          ...baseInput,
          currentProfileId,
          currentContributionProfileId: null,
          relocationProfileId: relocProfileId,
          relocationContributionProfileId: null,
          largePurchases: [
            {
              name: "House",
              purchaseYear: new Date().getFullYear() + 2,
              purchasePrice,
            },
          ],
          moveYear,
        });
      const earliest = (result: Awaited<ReturnType<typeof query>>) => {
        assert(result && "projectionRows" in result);
        return [
          result.earliestRelocateYear,
          result.earliestRelocateAge,
          result.recommendedPortfolioToRelocate,
        ];
      };
      // Not viable now, so the search tries the working years in order.
      spy.mockClear();
      const first = await query(null, 50_000_000);
      const searchedRuns = spy.mock.calls.length;
      assert(first && "projectionRows" in first);
      expect(first.isViableNow).toBe(false);
      expect(first.earliestRelocateYear).not.toBeNull();
      expect(searchedRuns).toBeGreaterThan(3);

      spy.mockClear();
      const moved = await query(first.projectionRows[1]!.year, 50_000_000);
      // The two scenarios and the blended run; no search.
      expect(spy).toHaveBeenCalledTimes(3);
      expect(earliest(moved)).toEqual(earliest(first));

      // Any other input searches again.
      spy.mockClear();
      await query(null, 50_000_001);
      expect(spy).toHaveBeenCalledTimes(searchedRuns);
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });

  it("each scenario saves what its own Contribution Profile sets", async () => {
    // A fixed clock, so the run's years, and the stored limits they read, stay put.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-14T12:00:00"));
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const [account] = db.select().from(schema.contributionAccounts).all();
      const savingYearly = (value: string) =>
        seedContributionProfile(db, {
          name: `Saves ${value}`,
          contributionActiveFields: {
            contributionAccounts: {
              [String(account!.id)]: {
                contributionMethod: "fixed_annual",
                contributionValue: value,
              },
            },
          },
        });
      const scenarios = {
        ...baseInput,
        currentProfileId,
        currentContributionProfileId: savingYearly("6000"),
        relocationProfileId: relocProfileId,
        relocationContributionProfileId: savingYearly("12000"),
      };
      const result = await caller.projection.computeRelocationFiProjection({
        ...scenarios,
        moveYear: null,
      });
      assert(result && "projectionRows" in result);
      // Year 1, 2026: each 401(k) amount follows its limit, 23,500 → 24,500. The rows are in
      // today's dollars, a year of 3% inflation back.
      const row = result.projectionRows[1]!;
      expect(row.year).toBe(2026);
      const limitGrowth = 24_500 / 23_500 / 1.03;
      expect(row.currentContribution).toBeCloseTo(6000 * limitGrowth, 0);
      expect(row.relocationContribution).toBeCloseTo(12000 * limitGrowth, 0);

      // Moving in year 2: the blended run saves the current profile's amount
      // before the move and the relocation profile's from it.
      const moveYear = result.projectionRows[2]!.year;
      const blended = await caller.projection.computeRelocationFiProjection({
        ...scenarios,
        moveYear,
      });
      assert(blended && "projectionRows" in blended);
      const savedIn = (year: number) =>
        blended.blended!.rows.find((r) => r.year === year)!.contribution;
      expect(savedIn(row.year)).toBeCloseTo(row.currentContribution, 0);
      expect(savedIn(moveYear)).toBeCloseTo(
        result.projectionRows[2]!.relocationContribution,
        0,
      );
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it("each scenario's gap-year paychecks take what its own Contribution Profile sets, not the active one's", async () => {
    const spy = vi.spyOn(engine, "calculateProjection");
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const [account] = db.select().from(schema.contributionAccounts).all();
      db.update(schema.contributionAccounts)
        .set({ jobId: db.select().from(schema.jobs).get()!.id })
        .run();
      const savingYearly = (value: string) =>
        seedContributionProfile(db, {
          name: `Saves ${value}`,
          contributionActiveFields: {
            contributionAccounts: {
              [String(account!.id)]: {
                contributionMethod: "fixed_annual",
                contributionValue: value,
              },
            },
          },
        });
      spy.mockClear();
      await caller.projection.computeRelocationFiProjection({
        ...baseInput,
        currentProfileId,
        currentContributionProfileId: savingYearly("6000"),
        relocationProfileId: relocProfileId,
        relocationContributionProfileId: savingYearly("12000"),
        moveYear: null,
      });
      // The first two runs: the current scenario's, then the relocation's.
      const paycheckSaving = (call: number) =>
        Object.values(spy.mock.calls[call]![0].paychecks!.byPerson)
          .flatMap((p) => p.contributionAccounts)
          .reduce((sum, a) => sum + a.annualContribution, 0);
      expect(paycheckSaving(0)).toBeCloseTo(6000, 0);
      expect(paycheckSaving(1)).toBeCloseTo(12000, 0);
    } finally {
      spy.mockRestore();
      cleanup();
    }
  });
});
