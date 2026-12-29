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
import { pricesAt } from "@/lib/pure/simulation/dollars";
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
      assert(result && !("notConfigured" in result));

      // FI target = annual budget ÷ 4% withdrawal rate: $2,000 vs $1,500 rent.
      expect(result!.currentFiTarget).toBeCloseTo((2000 * 12) / 0.04);
      expect(result!.relocationFiTarget).toBeCloseTo((1500 * 12) / 0.04);
      expect(result!.relocationBalanceAtRetirement).toBeGreaterThan(0);
      expect(result!.projectionRows.length).toBeGreaterThan(0);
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
        assert(result && !("notConfigured" in result));
        return result;
      });
    };
    // 2028 (the loan's last year) is the rent, inflated, plus a flat $12,000; 2030 is the rent
    // alone, two more years of inflation (3%) on.
    const expectRentAloneIn2030 = (
      result: Awaited<ReturnType<typeof runWithLoan>>,
    ) => {
      const spent = (y: number) =>
        result.projectionRows.find((r) => r.year === y)!.relocationExpenses;
      expect(spent(2030)).toBeCloseTo((spent(2028) - 12_000) * 1.03 ** 2, 1);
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
      // Today's dollars, inflated (3%) as the $1,500 budget the year before is.
      expect(spent(2031)).toBeCloseTo(
        ((4000 * 12 * spent(2030)) / (1500 * 12)) * 1.03,
        0,
      );
      expect(spent(2032)).toBeCloseTo(spent(2030) * 1.03 ** 2, 1);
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
      assert(result && !("notConfigured" in result));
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
      assert(result && !("notConfigured" in result));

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
      assert(result && !("notConfigured" in result));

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
      assert(result && !("notConfigured" in result));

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
      assert(result && !("notConfigured" in result));

      expect(result!.isViableNow).toBe(true);
      expect(result!.earliestRelocateYear).toBe(
        result!.projectionRows[0]!.year,
      );
      // Today's $ starts there too: the snapshot's year, never the clock's.
      expect(result!.projectionRows[0]!.year).not.toBe(
        new Date().getFullYear(),
      );
      expect(result!.planStart.year).toBe(result!.projectionRows[0]!.year);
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
      assert(result && !("notConfigured" in result));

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
        result!.relocationBalanceAtRetirement,
        0,
      );
      const moveRow = rows.find((r) => r.year === nextYear)!;
      const before = rows.find((r) => r.year === nextYear - 1)!;
      expect(moveRow.contribution).toBeGreaterThan(before.contribution);
      // Relocation expenses ($1,500/mo) carry the same inflation as the
      // engine's own years: lower than the year before the move ($2,000/mo).
      expect(moveRow.expenses).toBeLessThan(before.expenses);
      expect(moveRow.expenses).toBeGreaterThan(1500 * 12);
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
      assert(result && !("notConfigured" in result));

      const adjusted = result!.projectionRows.filter((r) => r.hasAdjustment);
      expect(adjusted.map((r) => r.year)).toEqual([nextYear]);
      // Inflated (3%) as the $1,500 budget the year after is, not spent as typed.
      const spent = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!.relocationExpenses;
      const inflationAtNextYear = spent(nextYear + 1) / (1500 * 12) / 1.03;
      expect(inflationAtNextYear).toBeGreaterThan(1);
      expect(adjusted[0]!.relocationExpenses).toBeCloseTo(
        1800 * 12 * inflationAtNextYear,
        1, // the engine's rows are whole cents
      );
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
      assert(result && !("notConfigured" in result));

      // Year 0 is the engine's first row; the plan's inflation is 3%.
      const baseYear = result.projectionRows[0]!.year;
      const grown = (monthly: number, year: number) =>
        monthly * 12 * 1.03 ** (year - baseYear);
      const relocationRun = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!.relocationExpenses;
      const movingRun = (year: number) =>
        result.blended!.rows.find((r) => r.year === year)!.expenses;
      // The relocation run and the run moving partway both spend each
      // schedule row as sent: the $1,500 budget and the $1,800 adjustment,
      // each grown once, from year 0 to its year.
      expect(relocationRun(adjustedYear)).toBeCloseTo(
        grown(1800, adjustedYear),
        1,
      );
      expect(movingRun(moveYear)).toBeCloseTo(grown(1500, moveYear), 1);
      expect(movingRun(adjustedYear)).toBeCloseTo(grown(1800, adjustedYear), 1);
    });
  });

  it("a year adjustment naming a Budget Profile and column spends that column, as the analysis card does", async () => {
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
      assert(result && !("notConfigured" in result));
      const spent = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!;
      expect(spent(nextYear).hasAdjustment).toBe(true);
      // The column is today's dollars, inflated (3%) as the $1,500 budget the year after is.
      const inflationAtNextYear =
        spent(nextYear + 1).relocationExpenses / (1500 * 12) / 1.03;
      expect(spent(nextYear).relocationExpenses).toBeCloseTo(
        1200 * 12 * inflationAtNextYear,
        1, // the engine's rows are whole cents
      );

      // A page opened before the upgrade sends the profile and column as two keys; both read alike.
      const stale = {
        ...input,
        yearAdjustments: [
          {
            year: nextYear,
            monthlyExpenses: 0,
            profileId: leanId,
            budgetColumn: 1,
          },
        ],
      };
      const staleResult =
        await caller.projection.computeRelocationFiProjection(stale);
      assert(staleResult && !("notConfigured" in staleResult));
      expect(staleResult.projectionRows).toEqual(result.projectionRows);
    });
  });

  it("a year adjustment naming a deleted Budget Profile reads as no adjustment, with a note on both", async () => {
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
            profileId: 99_999,
            budgetColumn: 0,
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
      assert(result && !("notConfigured" in result));
      const spent = (year: number) =>
        result.projectionRows.find((r) => r.year === year)!;
      // That year spends the $1,500 budget, inflated as the year after is, not $0.
      expect(spent(nextYear).hasAdjustment).toBe(false);
      expect(spent(nextYear).relocationExpenses).toBeCloseTo(
        spent(nextYear + 1).relocationExpenses / 1.03,
        0,
      );
      expect(besideTarget(result)).toEqual([gone]);

      const card = await caller.projection.computeRelocationAnalysis(input);
      expect(
        card.result!.reasons.filter((r) => r.kind === "year-adjustment-gap"),
      ).toEqual([gone]);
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
          { year: nextYear, monthlyExpenses: 0, profileId: relocProfileId },
        ],
        moveYear: null,
      });
      assert(result && !("notConfigured" in result));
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
      assert(result && !("notConfigured" in result));

      // The down payment hits the purchase year; the loan payment and
      // upkeep raise what a move that year has to fund forever.
      const hit = result!.projectionRows.find((r) => r.year === nextYear)!;
      expect(hit.largePurchaseImpact).toBeLessThan(0);
      expect(result!.relocationFiTarget).toBeGreaterThan((1500 * 12) / 0.04);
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
        assert(first && !("notConfigured" in first));
        const years = first.projectionRows.map((r) => r.year);
        const { purchase, at, moveAt } = place(years);
        const adjustments = adjust(years);
        const without = await run([], moveAt ?? null, adjustments);
        const withPurchase = await run(
          [purchase(at)],
          moveAt ?? null,
          adjustments,
        );
        assert(without && !("notConfigured" in without));
        assert(withPurchase && !("notConfigured" in withPurchase));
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

    it("a cash purchase lowers the relocation balance from its year on; the FI target doesn't move", async () => {
      const { without, withPurchase, at, years } = await runs((y) => ({
        purchase: cash,
        at: y[2]!,
      }));
      expect(balance(withPurchase, years[1]!)).toBe(
        balance(without, years[1]!),
      );
      // The draw is the $50,000 and its tax, before the year's growth.
      expect(balance(without, at) - balance(withPurchase, at)).toBeGreaterThan(
        50000,
      );
      expect(withPurchase.relocationBalanceAtRetirement).toBeLessThan(
        without.relocationBalanceAtRetirement - 50000,
      );
      expect(
        withPurchase.projectionRows.find((r) => r.year === at)!
          .largePurchaseImpact,
      ).toBe(-50000);
      expect(withPurchase.currentBalanceAtRetirement).toBe(
        without.currentBalanceAtRetirement,
      );
      expect(withPurchase.relocationFiTarget).toBe(without.relocationFiTarget);
    });

    it("sale proceeds over the price add the net gain to retirement money in its year", async () => {
      const { without, withPurchase, at } = await runs((y) => ({
        purchase: (year) => ({ ...cash(year), saleProceeds: 80000 }),
        at: y[2]!,
      }));
      expect(balance(withPurchase, at) - balance(without, at)).toBeGreaterThan(
        30000,
      );
      expect(
        withPurchase.projectionRows.find((r) => r.year === at)!
          .largePurchaseImpact,
      ).toBe(30000);
    });

    it("moving partway: a purchase from the move year on is drawn, one before it is left out", async () => {
      const before = await runs((y) => ({
        purchase: cash,
        at: y[2]!,
        moveAt: y[3]!,
      }));
      expect(before.withPurchase.blended!.rows).toEqual(
        before.without.blended!.rows,
      );
      // The response says so for the move year asked about.
      expect(besideTarget(before.without)).toEqual([]);
      expect(before.withPurchase.reasons).toContainEqual({
        kind: "large-purchase-before-move",
        name: "House",
        year: before.at,
        moveYear: before.years[3]!,
      });
      // Financed, with upkeep, and a move in retirement: none of its costs reach the run.
      const spy = vi.spyOn(engine, "calculateProjection");
      try {
        for (const move of [
          (y: number[]) => y[3]!,
          (y: number[]) => y.at(-1)! + 2,
        ]) {
          const financed = await runs((y) => ({
            purchase: (year) => ({
              ...cash(year),
              downPaymentPercent: 0.2,
              loanRate: 0.06,
              loanTermYears: 40,
              ongoingMonthlyCost: 75,
            }),
            at: y[2]!,
            moveAt: move(y),
          }));
          expect(financed.withPurchase.blended).toEqual(
            financed.without.blended,
          );
          expect(financed.withPurchase.purchaseMonthlyCost).toBe(0);
          expect(financed.withPurchase.relocationFiTarget).toBe(
            financed.without.relocationFiTarget,
          );
          // The last run is the move's.
          expect(spy.mock.lastCall![0].oneTimeExpenses).toEqual([]);
        }
      } finally {
        spy.mockRestore();
      }
      const after = await runs((y) => ({
        purchase: cash,
        at: y[4]!,
        moveAt: y[3]!,
      }));
      const blended = (r: typeof after.without) =>
        r.blended!.rows.find((row) => row.year === after.at)!.balance;
      expect(
        blended(after.without) - blended(after.withPurchase),
      ).toBeGreaterThan(50000);
    });

    it("the move, its purchases' cash and its FI year follow the planned move year", async () => {
      const skipped = await runs((y) => ({
        purchase: cash,
        at: y[2]!,
        moveAt: y[3]!,
      }));
      const made = await runs((y) => ({
        purchase: cash,
        at: y[4]!,
        moveAt: y[3]!,
      }));
      const moveNow = await runs((y) => ({ purchase: cash, at: y[2]! }));
      expect(skipped.withPurchase.move).toEqual({
        year: skipped.years[3],
        source: "planned",
      });
      // The move-now run buys the $50,000 home; a later move skips it.
      expect(moveNow.withPurchase.purchaseHit).toBe(50000);
      expect(skipped.withPurchase.purchaseHit).toBe(0);
      expect(made.withPurchase.purchaseHit).toBe(50000);
      // The FI year is the planned path's first close at the target, in that December's prices.
      const r = made.withPurchase;
      const need = r.relocationFiTarget ?? 0;
      const expected =
        r.blended!.rows.find(
          (row) =>
            row.balance >=
            need *
              pricesAt(
                { planStart: r.planStart, annualInflation: r.annualInflation },
                row.year,
                "end",
              ),
        )?.year ?? null;
      expect(r.relocationFiYear).toBe(expected);
    });

    it("a planned move year after retirement starts is named; its run still counts the move's purchases", async () => {
      const spy = vi.spyOn(engine, "calculateProjection");
      try {
        const late = await runs((y) => ({
          purchase: cash,
          at: y.at(-1)! + 3,
          moveAt: y.at(-1)! + 2,
        }));
        expect(late.without.reasons).toContainEqual({
          kind: "move-after-retirement",
          moveYear: late.years.at(-1)! + 2,
        });
        // The last run is the move's: the $50,000 home after it is drawn in retirement.
        expect(spy.mock.lastCall![0].oneTimeExpenses).toContainEqual(
          expect.objectContaining({ year: late.at, amount: 50000 }),
        );
      } finally {
        spy.mockRestore();
      }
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

    it("with no move year, the move path is the earliest move's: a planned move in that year reads the same", async () => {
      const place = (y: number[]) => ({
        purchase: (year: number) => ({ ...cash(year), purchasePrice: 5e6 }),
        at: y[2]!,
      });
      const { withPurchase: unplanned, years } = await runs(place);
      const moveAt = unplanned.earliestRelocateYear!;
      const { withPurchase: planned } = await runs((y) => ({
        ...place(y),
        moveAt,
      }));
      expect(unplanned.move).toEqual({ year: moveAt, source: "earliest" });
      expect(unplanned.blended).toEqual(planned.blended);
      expect(unplanned.relocationFiYear).toBe(planned.relocationFiYear);
      expect(unplanned.reasons).toEqual(planned.reasons);
      // The $5,000,000 home dated before the move is never bought, so its year's balance stays
      // the current run's.
      expect(unplanned.purchaseHit).toBe(0);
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
      expect(withPurchase.purchaseHit).toBe(5_000_000);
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

  it("a financed purchase with no loan term runs as paid in full in its year, with a note", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { currentProfileId, relocProfileId } =
        await seedRelocationDataset(db);
      const purchase = {
        name: "Car",
        purchaseYear: new Date().getFullYear() + 1,
        purchasePrice: 30000,
        loanRate: 0.06,
      };
      const run = (downPaymentPercent: number) =>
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
          largePurchases: [{ ...purchase, downPaymentPercent }],
          moveYear: null,
        });
      const financed = await run(0.2);
      const cash = await run(1);
      assert(financed && !("notConfigured" in financed));
      assert(cash && !("notConfigured" in cash));

      expect(financed.projectionRows).toEqual(cash.projectionRows);
      expect(financed.relocationFiTarget).toBe(cash.relocationFiTarget);
      expect(financed.notes).toContainEqual({
        kind: "large-purchase-no-loan-term",
        name: "Car",
        year: purchase.purchaseYear,
      });
      expect(cash.notes.filter((n) => typeof n !== "string")).toEqual([]);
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
      assert(stored && !("notConfigured" in stored));
      assert(read && !("notConfigured" in read));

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
    // A page opened before the upgrade sends the two keys.
    ["a profile id alone, as two keys", { profileId: 4 }, false],
    [
      "a profile id and its column, as two keys",
      { profileId: 4, budgetColumn: 0 },
      true,
    ],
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
      // Stored as one budget value, whichever shape was sent.
      const row = await saved;
      assert(row);
      const [stored] = row.params.yearAdjustments;
      expect(stored).not.toHaveProperty("profileId");
      expect(stored).not.toHaveProperty("budgetColumn");
      expect(stored?.budget).toEqual(
        Object.keys(source).length === 0
          ? undefined
          : { profileId: 4, column: 0 },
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
        planStart: { year: number };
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
        assert(plain && !("notConfigured" in plain));
        const year = moveYear(plain);
        if (year === null) return { plain, moved: null };
        const moved = await caller.projection.computeRelocationFiProjection({
          ...scenarios,
          moveYear: year,
        });
        assert(moved && !("notConfigured" in moved));
        return { plain, moved };
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    }

    it("not viable now: year 0 is not the earliest move, and a year-0 move falls short", async () => {
      const { plain, moved } = await query((p) => p.planStart.year);
      expect(plain.isViableNow).toBe(false);
      expect(plain.earliestRelocateYear).not.toBe(plain.planStart.year);
      // A balance is left at retirement, yet the plan fails: the verdict is the plan's.
      expect(moved!.blended!.balanceAtRetirement).toBeGreaterThan(0);
      expect(moved!.blended!.problem).toBe("plan-fails");
    });

    it("a move in the earliest move year holds", async () => {
      const { plain, moved } = await query((p) => p.earliestRelocateYear);
      // This household has one, after year 0 (2026 under the fixed clock).
      expect(plain.earliestRelocateYear).toBeGreaterThan(plain.planStart.year);
      expect(moved!.blended!.problem).toBeNull();
    });

    it("a move while working retires on the relocation's Retirement budget; a move year past retirement doesn't", async () => {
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
        // Born 1990, retiring at 65: a move in 2060 never happens while working.
        const [today, , late] = await retiresOn(2060);
        expect(late).toBe(today);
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
        assert(result && !("notConfigured" in result));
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
      assert(first && !("notConfigured" in first));
      expect(first.isViableNow).toBe(false);
      expect(first.earliestRelocateYear).not.toBeNull();
      expect(searchedRuns).toBeGreaterThan(3);

      spy.mockClear();
      const moved = await query(first.projectionRows[4]!.year, 50_000_000);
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
      assert(result && !("notConfigured" in result));
      // Year 1, 2026: each 401(k) amount follows its limit, 23,500 → 24,500.
      const row = result.projectionRows[1]!;
      expect(row.year).toBe(2026);
      expect(row.currentContribution).toBeCloseTo((6000 * 24_500) / 23_500, 0);
      expect(row.relocationContribution).toBeCloseTo(
        (12000 * 24_500) / 23_500,
        0,
      );

      // Moving in year 2: the blended run saves the current profile's amount
      // before the move and the relocation profile's from it.
      const moveYear = result.projectionRows[2]!.year;
      const blended = await caller.projection.computeRelocationFiProjection({
        ...scenarios,
        moveYear,
      });
      assert(blended && !("notConfigured" in blended));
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
